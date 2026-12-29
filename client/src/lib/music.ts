import { musicBus } from './sound';
import { disk, useStore } from './store';

/**
 * Quiet music for the room, played live: a tanpura drone on D, and now and then a
 * short sitar phrase in raag Bhupali, which has no tense notes. It's never the same
 * twice, and it's off until somebody asks for it.
 */
const cache = new Map<string, { b: AudioBuffer; rate: number }>();
function string(c: BaseAudioContext, freq: number, secs: number, bright: number): { b: AudioBuffer; rate: number } {
  const key = `${freq}${secs}`;
  const have = cache.get(key);
  if (have) return have;
  const sr = c.sampleRate;
  const n = Math.round(sr / freq - 0.5);
  const b = c.createBuffer(1, sr * secs, sr);
  const d = b.getChannelData(0);
  let low = 0;
  for (let i = 0; i < n; i++) d[i] = low += (Math.random() * 2 - 1 - low) * bright;
  const mean = d.reduce((t, x) => t + x, 0) / n; // the loop would hold on to any offset for ever
  for (let i = 0; i < n; i++) d[i] -= mean;
  const keep = 0.001 ** (1 / (freq * secs * 0.9)); // fades away just as the recording ends
  for (let i = n + 1; i < d.length; i++) d[i] = (d[i - n] + d[i - n - 1]) * 0.5 * keep;
  let peak = 0;
  for (const x of d) peak = Math.max(peak, Math.abs(x));
  for (let i = 0; i < d.length; i++) d[i] *= Math.min(1, (d.length - i) / (sr * 0.2)) / peak;
  // The loop can only be a whole number of samples, so tune the rest by speed.
  const made = { b, rate: (freq * (n + 0.5)) / sr };
  cache.set(key, made);
  return made;
}

const D = 146.83;
const DRONE = [D * 0.75, D, D, D / 2];
const SCALE = [0.5, 0.5625, 0.625, 0.75, 0.84375, 1, 1.125, 1.25, 1.5, 1.6875, 2].map((r) => r * D * 2);
let timer = 0;
let bus: GainNode | null = null;
let droneAt = 0;
let beat = 0;
let tuneAt = 0;
let step = 5;

function pluck(c: AudioContext, freq: number, at: number, vol: number, secs: number, bright: number): void {
  const { b, rate } = string(c, freq, secs, bright);
  const s = c.createBufferSource();
  const g = c.createGain();
  s.buffer = b;
  s.playbackRate.value = rate;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.012);
  s.connect(g).connect(bus!);
  s.start(at);
}
function schedule(): void {
  const m = musicBus();
  if (!m) return;
  const { c, out } = m;
  if (!bus) {
    bus = c.createGain();
    bus.gain.value = 0;
    bus.gain.linearRampToValueAtTime(0.3, c.currentTime + 3);
    const soft = c.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 2400;
    bus.connect(soft).connect(out);
    droneAt = c.currentTime + 0.2;
    tuneAt = droneAt + 5;
  }
  const until = c.currentTime + 1.5;
  if (droneAt < c.currentTime) { droneAt = c.currentTime + 0.1; tuneAt = Math.max(tuneAt, droneAt + 1); } // the tab was asleep
  for (; droneAt < until; droneAt += beat % 4 === 0 ? 1.45 : 1.05) pluck(c, DRONE[beat++ % 4], droneAt, 0.42, 6, 0.3);
  while (tuneAt < until) {
    const notes = 3 + Math.floor(Math.random() * 4);
    let t = tuneAt;
    for (let i = 0; i < notes; i++) {
      step = Math.max(1, Math.min(9, step + [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)]));
      if (i === notes - 1) step = Math.random() < 0.6 ? 5 : 3; // come to rest on Sa or Pa
      pluck(c, SCALE[step], t, i === notes - 1 ? 0.5 : 0.4, 3, 0.55);
      t += i === notes - 1 ? 0 : [0.42, 0.42, 0.63, 0.84][Math.floor(Math.random() * 4)];
    }
    tuneAt = t + 4 + Math.random() * 5;
  }
}
function stop(): void {
  clearInterval(timer);
  timer = 0;
  const old = bus;
  bus = null;
  if (old) {
    const now = old.context.currentTime;
    old.gain.cancelScheduledValues(now);
    old.gain.setTargetAtTime(0, now, 0.3);
    setTimeout(() => old.disconnect(), 2000);
  }
}
function update(): void {
  const s = useStore.getState();
  const want = s.music && !s.muted && !!(s.view || s.andar) && !document.hidden;
  if (want && !timer) { schedule(); timer = window.setInterval(schedule, 500); }
  if (!want && timer) stop();
}
useStore.subscribe(update);
document.addEventListener('visibilitychange', update);

export function setMusic(music: boolean): void {
  useStore.setState({ music });
  disk.set('music', music);
}
