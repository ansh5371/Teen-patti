import type { GameEvent, RoomView } from '../../../server/src/protocol';
import { disk, useStore, type SoundStyle } from './store';

/**
 * All sound is built in the browser, with no files to load. Nothing here is a
 * bare beep: cards and chips are shaped noise plus the short, uneven ringing of
 * real clay and wood, strings are a plucked-string model, and everything shares
 * a small room echo. Browsers keep audio locked until the first tap.
 */
let ctx: AudioContext | null = null;
let master: GainNode;
let dry: AudioNode;
let echo: GainNode;
let hiss: AudioBuffer;
const strings = new Map<number, AudioBuffer>();

export function unlock(): void {
  if (!ctx) {
    ctx = new AudioContext();
    build(ctx);
  }
  if (ctx.state !== 'running') void ctx.resume();
}
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);

function build(c: BaseAudioContext): void {
  const rate = c.sampleRate;
  master = c.createGain();
  master.gain.value = useStore.getState().volume;
  const soft = c.createBiquadFilter(); // takes the glassy edge off everything
  soft.type = 'lowpass';
  soft.frequency.value = 7500;
  const glue = c.createDynamicsCompressor();
  glue.threshold.value = -14;
  soft.connect(glue).connect(master).connect(c.destination);
  dry = soft;

  // A small, dark room: half a second of fading noise.
  const ir = c.createBuffer(2, rate * 0.6, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < d.length; i++) {
      low += ((Math.random() * 2 - 1) - low) * 0.25;
      d[i] = low * (1 - i / d.length) ** 3.5;
    }
  }
  const verb = c.createConvolver();
  verb.buffer = ir;
  echo = c.createGain();
  echo.gain.value = 0.35;
  echo.connect(verb).connect(soft);

  hiss = c.createBuffer(1, rate, rate);
  const n = hiss.getChannelData(0);
  for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
}

function ready(): AudioContext | null {
  return !useStore.getState().muted && ctx?.state === 'running' ? ctx : null;
}
const vary = (x: number, by = 0.06) => x * (1 + (Math.random() - 0.5) * 2 * by);

function envelope(c: BaseAudioContext, t: number, attack: number, len: number, vol: number, wet: number): GainNode {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + len);
  g.connect(dry);
  if (wet) {
    const w = c.createGain();
    w.gain.value = wet;
    g.connect(w).connect(echo);
  }
  return g;
}

/** Paper, air and friction: noise swept through a filter. */
function brush(at: number, from: number, to: number, attack: number, len: number, vol: number, q = 0.7): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime + at;
  const s = c.createBufferSource();
  s.buffer = hiss;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = q;
  f.frequency.setValueAtTime(vary(from), t);
  f.frequency.exponentialRampToValueAtTime(vary(to), t + attack + len);
  s.connect(f).connect(envelope(c, t, attack, len, vol, 0.25));
  s.start(t, Math.random() * 0.5);
  s.stop(t + attack + len + 0.02);
}

/** Something solid being struck: a few unrelated tones that die at once. */
function strike(at: number, base: number, partials: [ratio: number, vol: number, len: number][], vol: number, wet = 0.4): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime + at;
  for (const [ratio, v, len] of partials) {
    const o = c.createOscillator();
    o.frequency.value = base * ratio;
    o.connect(envelope(c, t, 0.001, len, vol * v, wet));
    o.start(t);
    o.stop(t + len + 0.03);
  }
}

const chip = (at: number, vol = 0.09) => {
  strike(at, vary(1750, 0.12), [[1, 1, 0.028], [1.58, 0.7, 0.02], [2.24, 0.4, 0.014], [0.31, 0.6, 0.03]], vol);
  brush(at, 4200, 2600, 0.001, 0.014, vol * 1.6);
};
const wood = (at: number, base: number, vol = 0.22) => {
  strike(at, base, [[1, 1, 0.09], [2.42, 0.35, 0.04], [4.1, 0.12, 0.02]], vol, 0.6);
  brush(at, 1400, 700, 0.001, 0.012, vol * 0.8);
};
/** Tabla: "ge" is the deep, bending left drum; "na" the ringing right one. */
const tabla = (at: number, stroke: 'ge' | 'na', vol = 0.3) => {
  const c = ready();
  if (!c) return;
  if (stroke === 'na') return strike(at, 292, [[1, 0.7, 0.16], [2.01, 1, 0.13], [3.02, 0.45, 0.09], [4.9, 0.15, 0.03]], vol * 0.6);
  const t = c.currentTime + at;
  const o = c.createOscillator();
  o.frequency.setValueAtTime(74, t);
  o.frequency.exponentialRampToValueAtTime(118, t + 0.09);
  o.frequency.exponentialRampToValueAtTime(82, t + 0.34);
  o.connect(envelope(c, t, 0.004, 0.36, vol, 0.2));
  o.start(t);
  o.stop(t + 0.42);
};

/** Karplus–Strong: a burst of noise circling a loop turns into a plucked string. */
function stringBuffer(c: BaseAudioContext, freq: number): AudioBuffer {
  let buf = strings.get(freq);
  if (buf) return buf;
  const rate = c.sampleRate;
  buf = c.createBuffer(1, rate * 1.8, rate);
  const d = buf.getChannelData(0);
  const n = Math.round(rate / freq);
  let low = 0;
  for (let i = 0; i < n; i++) d[i] = low += ((Math.random() * 2 - 1) - low) * 0.45;
  for (let i = n + 1; i < d.length; i++) d[i] = (d[i - n] * 0.5 + d[i - n - 1] * 0.5) * 0.9965;
  let peak = 0;
  for (const x of d) peak = Math.max(peak, Math.abs(x));
  for (let i = 0; i < d.length; i++) d[i] /= peak;
  strings.set(freq, buf);
  return buf;
}
function pluck(at: number, freq: number, vol = 0.3): void {
  const c = ready();
  if (!c) return;
  const t = c.currentTime + at;
  const s = c.createBufferSource();
  s.buffer = stringBuffer(c, freq);
  s.connect(envelope(c, t, 0.002, 1.7, vol, 0.7));
  s.start(t);
}

const royal = () => useStore.getState().soundStyle === 'royal';
// Raag Bhupali on D: warm and settled, with no tense notes.
const [D, FS, A, B, D2] = [146.83, 185, 220, 246.94, 293.66];

export const sound = {
  card: (at = 0) => {
    brush(at, 2300, 1100, 0.018, 0.075, 0.2);
    brush(at + 0.07, 900, 420, 0.002, 0.03, 0.16);
  },
  flip: () => {
    brush(0, 1300, 2600, 0.05, 0.08, 0.17);
    brush(0.2, 1100, 480, 0.002, 0.045, 0.3);
  },
  pack: () => {
    brush(0, 1500, 480, 0.05, 0.22, 0.2);
    brush(0.2, 520, 260, 0.004, 0.06, 0.22);
  },
  chips: (n = 3, at = 0) => {
    for (let i = 0; i < n; i++) chip(at + i * 0.062 + Math.random() * 0.03, vary(0.09, 0.3));
  },
  turn: () => {
    if (royal()) { pluck(0, A, 0.3); pluck(0.16, D2, 0.34); } else { wood(0, 430); wood(0.14, 560); }
  },
  ask: () => {
    if (royal()) { tabla(0, 'na'); tabla(0.16, 'na'); tabla(0.32, 'ge'); } else { wood(0, 560, 0.18); wood(0.11, 560, 0.18); wood(0.22, 430, 0.22); }
  },
  win: (mine: boolean) => {
    if (royal()) {
      const v = mine ? 0.34 : 0.16;
      [D, FS, A, B, D2].forEach((f, i) => pluck(i * 0.13, f, v));
      if (mine) {
        [D, A, D2].forEach((f, i) => pluck(0.84 + i * 0.03, f, 0.3));
        (['ge', 'na', 'na', 'ge', 'na', 'ge'] as const).forEach((s, i) => tabla(0.05 + i * 0.13, s, 0.28));
        tabla(0.84, 'ge', 0.4);
      }
      return;
    }
    // A stack of chips being raked in, closing on a low, soft chord if it's yours.
    const n = mine ? 16 : 8;
    for (let i = 0; i < n; i++) chip(i * 0.045 + Math.random() * 0.025, vary(0.08, 0.35));
    if (mine) [D, A, D2].forEach((f, i) => pluck(0.55 + i * 0.05, f, 0.24));
  },
};

export function toggleMute(): void {
  const muted = !useStore.getState().muted;
  useStore.setState({ muted });
  disk.set('muted', muted);
}
export function setSound(p: { soundStyle?: SoundStyle; volume?: number }): void {
  useStore.setState(p);
  for (const [k, v] of Object.entries(p)) disk.set(k, v);
  if (ctx) master.gain.value = useStore.getState().volume;
}
/** A little of everything, so a style can be judged from the settings. */
export function previewSound(): void {
  unlock();
  setTimeout(() => {
    [0, 0.12, 0.24].forEach((t) => sound.card(t));
    sound.chips(4, 0.5);
    setTimeout(sound.turn, 1000);
  }, 60);
}

/** Seconds between dealt cards. The table animation uses the same number. */
export const DEAL_GAP = 0.09;

export function playEvents(events: GameEvent[], view: RoomView): void {
  for (const e of events) {
    if (e.type === 'deal') {
      const n = view.players.filter((p) => p.hasCards).length * 3;
      for (let i = 0; i < n; i++) sound.card(0.45 + i * DEAL_GAP);
    } else if (e.type === 'bet') {
      if (e.kind !== 'boot') sound.chips(e.raise ? 5 : 3, 0.4);
      else if (e.playerId === view.youId) sound.chips(3, 0.3);
    } else if (e.type === 'seen') { if (e.playerId === view.youId) sound.flip(); }
    else if (e.type === 'pack') sound.pack();
    else if (e.type === 'sideshow' && e.stage === 'asked') sound.ask();
  }
}
