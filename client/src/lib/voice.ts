import blobUrl from '../assets/munim.bin?url';
import index from './munim-index.json';
import { voiceBus } from './sound';
import { disk, useStore } from './store';

/**
 * Munim ji's voice: real clips, recorded with tools/make_voice.py, so he sounds the
 * same on every phone. They're packed into one file, and `index` says where each is:
 * { clip: [offset, bytes, milliseconds] }. Common first names have clips of their own,
 * played just before a line. An unusual name is simply left to the caption.
 */
const at = index as unknown as Record<string, [number, number, number]>;
let blob: Promise<ArrayBuffer> | null = null;
const ready = new Map<string, Promise<AudioBuffer>>();
let playing: AudioBufferSourceNode[] = [];
let turn = 0;

function download(): Promise<ArrayBuffer> {
  blob ??= (async () => {
    // The one-page build inlines the file, and a strict page may not fetch() a data: URL.
    if (blobUrl.startsWith('data:')) return Uint8Array.from(atob(blobUrl.slice(blobUrl.indexOf(',') + 1)), (x) => x.charCodeAt(0)).buffer;
    const r = await fetch(blobUrl);
    if (!r.ok) throw new Error(`Voice file: ${r.status}`);
    return r.arrayBuffer();
  })().catch((e) => { blob = null; throw e; });
  return blob;
}
function clip(c: BaseAudioContext, name: string): Promise<AudioBuffer> {
  let p = ready.get(name);
  if (!p) {
    const [from, size] = at[name];
    p = download().then((b) => c.decodeAudioData(b.slice(from, from + size)));
    p.catch(() => ready.delete(name));
    ready.set(name, p);
  }
  return p;
}

const nameClip = (who: string): string | null => {
  const key = `name:${who.toLowerCase().split(/[^a-z]+/).find(Boolean) ?? ''}`;
  return key in at ? key : null;
};
const parts = (line: string, who?: string) => [who ? nameClip(who) : null, line].filter((x): x is string => !!x && x in at);
const on = () => { const s = useStore.getState(); return !s.muted && s.dealerVoice; };

/** Milliseconds he'll need, or 0 if he won't be speaking. */
export const spokenFor = (line: string, who?: string) => (on() && voiceBus() ? parts(line, who).reduce((ms, x) => ms + at[x][2] + 80, 0) : 0);

/** Fetch his voice early, so the first line isn't late. */
export function warmUp(): void {
  if (on()) void download().catch(() => {});
}

export async function say(line: string, who?: string): Promise<void> {
  const bus = voiceBus();
  if (!bus || !on()) return;
  hush();
  const mine = turn;
  const asked = Date.now();
  try {
    const bufs = await Promise.all(parts(line, who).map((x) => clip(bus.c, x)));
    // Too late (slow connection) or already talking about something newer: let it go.
    if (mine !== turn || !on() || Date.now() - asked > 1500) return;
    let t = bus.c.currentTime + 0.02;
    for (const b of bufs) {
      const s = bus.c.createBufferSource();
      s.buffer = b;
      s.connect(bus.out);
      s.start(t);
      playing.push(s);
      t += b.duration + 0.06; // a comma's worth of pause after a name
    }
  } catch (e) {
    console.warn('Dealer voice not available', e);
  }
}
export function hush(): void {
  turn++;
  for (const s of playing) try { s.stop(); } catch { /* already finished */ }
  playing = [];
}
useStore.subscribe((s, was) => { if (s.muted && !was.muted) hush(); });

export function setDealerVoice(dealerVoice: boolean): void {
  useStore.setState({ dealerVoice });
  disk.set('dealerVoice', dealerVoice);
  if (dealerVoice) void say('hello-0');
  else hush();
}
