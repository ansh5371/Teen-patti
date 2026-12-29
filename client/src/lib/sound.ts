import type { GameEvent, RoomView } from '../../../server/src/protocol';
import { disk, useStore, type SoundStyle } from './store';

/**
 * Chips and cards are real recordings (Kenney's Casino Audio, CC0). The turn
 * signal, strings and drums are made in the browser: struck wood, a plucked-string
 * model and tabla, sharing a small room echo. Browsers keep audio locked until
 * the first tap.
 */
const files = import.meta.glob<string>('../assets/sfx/*.mp3', { eager: true, query: '?url', import: 'default' });
const takes = new Map<string, AudioBuffer>();
async function load(c: BaseAudioContext): Promise<void> {
  await Promise.all(Object.entries(files).map(async ([path, url]) => {
    try {
      // Small files are inlined as data: URLs, which a strict page may not fetch().
      const bytes = url.startsWith('data:')
        ? Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (x) => x.charCodeAt(0)).buffer
        : await (await fetch(url)).arrayBuffer();
      takes.set(path.split('/').pop()!.replace('.mp3', ''), await c.decodeAudioData(bytes));
    } catch (e) {
      console.warn('Sound not loaded', path, e);
    }
  }));
}
let ctx: AudioContext | null = null;
let master: GainNode;
let dry: AudioNode;
let table: AudioNode; // where the recordings go in
let echo: GainNode;
let speech: GainNode;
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
  speech = c.createGain();
  speech.gain.value = 2.0;
  speech.connect(glue);
  // Recorded close to the mic, so take some glare off the very top.
  const shelf = c.createBiquadFilter();
  shelf.type = 'highshelf';
  shelf.frequency.value = 5000;
  shelf.gain.value = -6;
  shelf.connect(glue);
  table = shelf;
  void load(c);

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
/** Where the dealer's voice goes in: past the filters, so speech stays crisp. */
export function voiceBus(): { c: AudioContext; out: AudioNode } | null {
  const c = ready();
  return c && { c, out: speech };
}
/** Music skips the filters too, and stays under everything else. */
export const musicBus = (): { c: AudioContext; out: AudioNode } | null => { const c = ready(); return c && { c, out: dry }; };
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

/** Different takes of the same action, so no two bets sound identical. */
const SETS = {
  lay: ['chip-lay-1', 'chip-lay-2', 'chip-lay-3'],
  bet: ['chips-stack-1', 'chips-stack-2', 'chips-stack-3', 'chips-stack-4', 'chips-stack-5', 'chips-stack-6', 'chips-collide-1', 'chips-collide-2', 'chips-collide-4'],
  raise: ['chips-handle-3', 'chips-handle-4', 'chips-handle-6'],
  rake: ['chips-handle-5'],
  deal: ['card-slide-1', 'card-slide-3', 'card-slide-4', 'card-slide-5', 'card-slide-6', 'card-slide-7'],
  flip: ['card-place-1', 'card-place-2', 'card-place-3'],
  pack: ['card-shove-2', 'card-shove-4'],
};
const lastTake: Record<string, string> = {};
function play(set: keyof typeof SETS, vol: number, at = 0): void {
  const c = ready();
  if (!c) return;
  const list = SETS[set].filter((x) => takes.has(x) && (SETS[set].length === 1 || x !== lastTake[set]));
  if (!list.length) return;
  const name = (lastTake[set] = list[Math.floor(Math.random() * list.length)]);
  const s = c.createBufferSource();
  s.buffer = takes.get(name)!;
  s.playbackRate.value = vary(0.96, 0.05);
  const g = c.createGain();
  g.gain.value = vary(vol, 0.12);
  s.connect(g).connect(table);
  s.start(c.currentTime + at);
}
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
  const mean = d.reduce((t, x) => t + x, 0) / n;
  for (let i = 0; i < n; i++) d[i] -= mean;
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

/** A short tap you can feel, on phones that allow it. */
const buzz = (p: number | number[]) => { if (!useStore.getState().muted && navigator.userActivation?.hasBeenActive) try { navigator.vibrate?.(p); } catch { /* not allowed here */ } };

export const sound = {
  /** Heavy doors: air, then a low bronze note. */
  doors: () => { brush(0.3, 260, 120, 0.25, 0.9, 0.16, 0.6); pluck(0.5, 73.42, 0.3); pluck(0.62, D, 0.16); },
  card: (at = 0) => play('deal', 0.16, at),
  flip: (at = 0.18) => play('flip', 0.3, at),
  pack: () => play('pack', 0.26),
  /** Timed to the moment the thrown chips land. */
  chips: (kind: 'lay' | 'bet' | 'raise', at = 0) => play(kind, kind === 'lay' ? 0.18 : 0.3, at),
  turn: () => {
    if (royal()) { pluck(0, A, 0.3); pluck(0.16, D2, 0.34); } else { wood(0, 430); wood(0.14, 560); }
  },
  ask: () => {
    if (royal()) { tabla(0, 'na'); tabla(0.16, 'na'); tabla(0.32, 'ge'); } else { wood(0, 560, 0.18); wood(0.11, 560, 0.18); wood(0.22, 430, 0.22); }
  },
  win: (mine: boolean) => {
    // The pot being raked in, then set down in front of the winner.
    play('rake', mine ? 0.34 : 0.2);
    play('bet', mine ? 0.3 : 0.16, 0.72);
    if (!mine) return;
    buzz([40, 60, 40, 60, 140]);
    [1.0, 1.18, 1.4].forEach((t) => play('bet', 0.16, t)); // coins settling
    if (royal()) {
      [D, FS, A, B, D2].forEach((f, i) => pluck(0.25 + i * 0.13, f, 0.3));
      [D, A, D2].forEach((f, i) => pluck(1.05 + i * 0.03, f, 0.26));
      (['ge', 'na', 'na', 'ge', 'na'] as const).forEach((s, i) => tabla(0.3 + i * 0.15, s, 0.24));
    } else {
      [D, A, D2].forEach((f, i) => pluck(0.8 + i * 0.05, f, 0.2));
    }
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
    [0, 0.14, 0.28].forEach((t) => sound.card(t));
    sound.chips('bet', 0.75);
    sound.chips('raise', 1.25);
    setTimeout(sound.turn, 2000);
  }, 150);
}

/** Seconds between dealt cards. The table animation uses the same number. */
export const DEAL_GAP = 0.09;

export function playEvents(events: GameEvent[], view: RoomView): void {
  for (const e of events) {
    if (e.type === 'deal') {
      const n = view.players.filter((p) => p.hasCards).length * 3;
      for (let i = 0; i < n; i++) sound.card(0.45 + i * DEAL_GAP);
    } else if (e.type === 'bet') {
      if (e.kind !== 'boot') sound.chips(e.raise ? 'raise' : 'bet', 0.5);
      else if (e.playerId === view.youId) sound.chips('lay', 0.42);
    } else if (e.type === 'seen') { if (e.playerId === view.youId) [0.18, 0.4, 1.25].forEach((t) => sound.flip(t)); }
    else if (e.type === 'result') { if (view.result?.reason !== 'last-standing') [0.25, 0.6, 0.95].forEach((t) => sound.flip(t)); }
    else if (e.type === 'pack') sound.pack();
    else if (e.type === 'sideshow' && e.stage === 'asked') sound.ask();
  }
}
