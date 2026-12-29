import type { GameEvent, RoomView } from '../../../server/src/protocol';
import { disk, useStore } from './store';

/**
 * Every sound is synthesised with Web Audio, so there are no files to load.
 * Browsers keep audio locked until the first tap, hence unlock().
 */
let ctx: AudioContext | null = null;
let out: GainNode;
let noise: AudioBuffer;

function audio(): AudioContext | null {
  if (useStore.getState().muted || !ctx || ctx.state !== 'running') return null;
  return ctx;
}

export function unlock(): void {
  if (!ctx) {
    ctx = new AudioContext();
    out = ctx.createGain();
    out.gain.value = 0.5;
    out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== 'running') void ctx.resume();
}
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);

export function toggleMute(): void {
  const muted = !useStore.getState().muted;
  useStore.setState({ muted });
  disk.set('muted', muted);
}

function tone(freq: number, at: number, len: number, vol: number, type: OscillatorType = 'sine'): void {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + at;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + len);
}

function swish(at: number, from: number, to: number, len: number, vol: number): void {
  const c = audio();
  if (!c) return;
  const t = c.currentTime + at;
  const s = c.createBufferSource();
  const f = c.createBiquadFilter();
  const g = c.createGain();
  s.buffer = noise;
  f.type = 'bandpass';
  f.Q.value = 1.2;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(f).connect(g).connect(out);
  s.start(t);
  s.stop(t + len);
}

/** Two detuned high partials with a fast decay: clay on clay. */
function clink(at: number, vol = 0.12): void {
  const f = 2600 + Math.random() * 900;
  tone(f, at, 0.07, vol, 'triangle');
  tone(f * 1.52, at + 0.004, 0.05, vol * 0.6);
}

export const sound = {
  card: (at = 0) => swish(at, 2600, 900, 0.11, 0.5),
  pack: () => { swish(0, 1500, 260, 0.32, 0.45); },
  flip: () => { swish(0, 900, 3200, 0.13, 0.4); swish(0.16, 2800, 1000, 0.07, 0.5); },
  chips: (n = 3, at = 0) => { for (let i = 0; i < n; i++) clink(at + i * 0.055 + Math.random() * 0.02); },
  turn: () => { tone(880, 0, 0.5, 0.2); tone(1318.5, 0.13, 0.8, 0.2); },
  ask: () => { tone(660, 0, 0.3, 0.2, 'triangle'); tone(554, 0.15, 0.5, 0.2, 'triangle'); },
  win: (mine: boolean) => {
    // A rising run in raag Bhupali (Sa Re Ga Pa Dha Sa), plucked.
    const notes = [523.3, 587.3, 659.3, 784, 880, 1046.5];
    notes.forEach((f, i) => {
      tone(f, i * 0.09, 0.7, mine ? 0.2 : 0.09, 'triangle');
      tone(f * 2, i * 0.09, 0.3, mine ? 0.06 : 0.02);
    });
    if (mine) [523.3, 659.3, 784, 1046.5].forEach((f) => tone(f, 0.62, 1.8, 0.12, 'triangle'));
  },
};

/** Seconds between dealt cards. The table animation uses the same number. */
export const DEAL_GAP = 0.09;

export function playEvents(events: GameEvent[], view: RoomView): void {
  for (const e of events) {
    if (e.type === 'deal') {
      const n = view.players.filter((p) => p.hasCards).length * 3;
      for (let i = 0; i < n; i++) sound.card(0.45 + i * DEAL_GAP);
    } else if (e.type === 'bet') {
      if (e.kind !== 'boot') sound.chips(e.raise ? 5 : 3, 0.3);
      else if (e.playerId === view.youId) sound.chips(4, 0.2);
    } else if (e.type === 'seen') sound.flip();
    else if (e.type === 'pack') sound.pack();
    else if (e.type === 'sideshow' && e.stage === 'asked') sound.ask();
  }
}
