/**
 * Reliable, private messaging over the page's live room.
 *
 *  player → host : one request at a time, held in the player's presence until the
 *                  host answers. Presence is re-sent by the platform, so it can't
 *                  get lost, and even view-only guests may set it.
 *  host → player : numbered packets on the "deal" topic. Moments can be dropped,
 *                  so the host repeats a packet until the player confirms it.
 */
import { useStore } from '../lib/store';
import { myPublicKey, open, seal } from './wire';

interface Peer { peer: string; sameTab: boolean; kind: string; presence: Record<string, any> }
interface LiveRoom {
  emit(topic: string, data: unknown): Promise<void>;
  on(topic: string, fn: (m: { peer: string; data?: any }) => void, err?: (e: { code: string }) => void): () => void;
  presence(patch: Record<string, unknown>): Promise<void>;
  onPeers(fn: (c: { peers: readonly Peer[]; joined: readonly Peer[]; left: readonly Peer[] }) => void, err?: (e: { code: string }) => void): () => void;
  onConnection(fn: (on: boolean) => void): () => void;
}
export interface OpenTable { peer: string; code: string; host: string; seats: number }
declare global { interface Window { claude?: { use(name: string): Promise<any> } } }

let room: LiveRoom | null = null;
let myPeer = '';
let peers = new Map<string, Peer>();
const watchers = new Set<(joined: string[], left: string[]) => void>();
const CHUNK = 2800;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

export const connect: Promise<boolean> = (async () => {
  try {
    room = (await window.claude?.use('room')) ?? null;
    if (!room || !crypto.subtle) throw new Error('no live room here');
    await room.presence({ pk: await myPublicKey() });
    const lost = () => useStore.setState({ online: 'off' });
    room.onPeers((c) => {
      peers = new Map(c.peers.map((p) => [p.peer, p]));
      myPeer = c.peers.find((p) => p.sameTab)?.peer ?? myPeer;
      useStore.setState({ tables: openTables() });
      watchers.forEach((fn) => fn(c.joined.map((p) => p.peer), c.left.map((p) => p.peer)));
    }, lost);
    room.on('deal', receive, lost);
    useStore.setState({ online: 'ready' });
    return true;
  } catch {
    room = null;
    useStore.setState({ online: 'off' });
    return false;
  }
})();

function openTables(): OpenTable[] {
  return [...peers.values()].flatMap((p) => {
    const t = p.presence.table;
    const code = str(t?.code, 6);
    if (p.peer === myPeer || !/^[A-Z0-9]{6}$/.test(code)) return [];
    return [{ peer: p.peer, code, host: str(t.host, 14) || 'Someone', seats: Number(t.seats) || 1 }];
  });
}
const keyOf = (peer: string) => str(peers.get(peer)?.presence.pk, 200);

// ───────────────────────── host side ─────────────────────────

interface Line {
  s: string;
  key: string;
  lastRequest: number;
  seq: number;
  waiting: unknown[];
  sent: { n: number; parts: string[]; at: number }[];
  chain: Promise<void>;
  flushing: boolean;
}
const lines = new Map<string, Line>();
export interface HostHooks { request(peer: string, body: any): unknown; gone(peer: string): void; back(peer: string): void }
let hooks: HostHooks | null = null;
let hostTimer = 0;

export function advertise(table: { code: string; host: string; seats: number } | null): void {
  void room?.presence({ table });
}

export function startHosting(h: HostHooks): void {
  hooks = h;
  clearInterval(hostTimer);
  hostTimer = window.setInterval(resend, 600);
}
export function stopHosting(): void {
  advertise(null);
  hooks = null;
  // Keep repeating the goodbye for a moment, then forget everybody.
  setTimeout(() => { if (!hooks) { clearInterval(hostTimer); lines.clear(); } }, 4000);
}

/** Queue something for one player. Whatever piles up within a moment shares a packet. */
export function sendTo(peer: string, msg: unknown): void {
  const l = lines.get(peer);
  if (!l) return;
  l.waiting.push(msg);
  if (l.flushing) return;
  l.flushing = true;
  setTimeout(() => {
    l.flushing = false;
    const batch = l.waiting.splice(0);
    l.chain = l.chain.then(async () => {
      const sealed = await seal(l.key, batch);
      const parts = sealed.match(new RegExp(`.{1,${CHUNK}}`, 'g')) ?? [];
      const packet = { n: ++l.seq, parts, at: Date.now() };
      l.sent.push(packet);
      if (l.sent.length > 80) l.sent.shift();
      transmit(peer, packet);
    }).catch((e) => console.error('Could not send', e));
  }, 25);
}
function transmit(peer: string, p: { n: number; parts: string[]; at: number }): void {
  p.at = Date.now();
  p.parts.forEach((d, i) => {
    room?.emit('deal', { to: peer, s: lines.get(peer)?.s, n: p.n, i, of: p.parts.length, d }).catch((e: { code?: string }) => {
      if (e.code === 'not_permitted') useStore.setState({ hostBlocked: true });
    });
  });
}
function resend(): void {
  for (const [peer, l] of lines) {
    const p = peers.get(peer);
    if (!p) continue;
    const got = p.presence.ack?.h === myPeer && p.presence.ack.s === l.s ? Number(p.presence.ack.n) : 0;
    l.sent = l.sent.filter((x) => x.n > got);
    for (const x of l.sent.slice(0, 3)) if (Date.now() - x.at > 1100) transmit(peer, x);
  }
}
watchers.add((joined, left) => {
  if (!hooks) return;
  for (const p of left) if (lines.has(p)) hooks.gone(p);
  for (const p of joined) if (lines.has(p)) hooks.back(p);
  for (const p of peers.values()) {
    const q = p.presence.ask;
    if (p.peer === myPeer || q?.h !== myPeer || typeof q.d !== 'string') continue;
    let l = lines.get(p.peer);
    if (!l) lines.set(p.peer, (l = { key: keyOf(p.peer), s: Math.random().toString(36).slice(2, 10), lastRequest: 0, seq: 0, waiting: [], sent: [], chain: Promise.resolve(), flushing: false }));
    if (!(q.n > l.lastRequest)) continue;
    l.lastRequest = q.n;
    const from = p.peer;
    const n = q.n;
    open(l.key, q.d).then((body) => {
      if (hooks) sendTo(from, { re: n, ack: hooks.request(from, body) });
    }).catch((e) => console.warn('Ignored an unreadable request', e));
  }
});

// ───────────────────────── player side ─────────────────────────

let host = '';
let asked = Date.now(); // keeps rising across reloads of the same table
let nextPacket = 1;
let stream = ''; // changes when the host starts afresh, and numbering with it
let partial = new Map<number, { of: number; got: string[] }>();
let reading: Promise<void> = Promise.resolve();
let onMessage: (m: any) => void = () => {};
const pending = new Map<number, (ack: any) => void>();
let queue: Promise<unknown> = Promise.resolve();

export function follow(peer: string, fn: (m: any) => void): void {
  onMessage = fn;
  if (peer === host) return;
  host = peer;
  stream = '';
  nextPacket = 1;
  partial = new Map();
}

export function ask(body: unknown, ms = 7000): Promise<any> {
  const run = async () => {
    const n = ++asked;
    const d = await seal(keyOf(host), body);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { pending.delete(n); reject(new Error('timeout')); }, ms);
      pending.set(n, (ack) => { clearTimeout(t); pending.delete(n); resolve(ack); });
      void room!.presence({ ask: { h: host, n, d } });
    });
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}

function receive(m: { peer: string; data?: any }): void {
  const d = m.data;
  if (m.peer !== host || d?.to !== myPeer) return;
  if (d.s !== stream) {
    stream = String(d.s);
    nextPacket = 1;
    partial = new Map();
  }
  if (d.n < nextPacket) return confirm(); // our confirmation got lost
  if (!(d.of > 0 && d.of < 40)) return;
  const p = partial.get(d.n) ?? { of: d.of, got: [] };
  p.got[d.i] = String(d.d);
  partial.set(d.n, p);
  for (;;) {
    const ready = partial.get(nextPacket);
    if (!ready || Object.keys(ready.got).length < ready.of) return;
    partial.delete(nextPacket);
    nextPacket++;
    const sealed = ready.got.join('');
    const from = host;
    reading = reading.then(async () => {
      for (const msg of await open(keyOf(from), sealed)) {
        if (msg.re) pending.get(msg.re)?.(msg.ack);
        else onMessage(msg);
      }
    }).catch((e) => console.warn('Ignored an unreadable packet', e));
    confirm();
  }
}
function confirm(): void {
  void room?.presence({ ack: { h: host, s: stream, n: nextPacket - 1 } });
}

/** Tells a seated player when the host disappears and comes back. */
export function watchHost(onGone: () => void, onBack: () => void): () => void {
  let away = false;
  const check = () => {
    const here = peers.has(host);
    if (!here && !away) { away = true; onGone(); }
    if (here && away) { away = false; onBack(); }
  };
  watchers.add(check);
  return () => void watchers.delete(check);
}
export function findTable(code: string): OpenTable | undefined {
  return openTables().find((t) => t.code === code);
}
