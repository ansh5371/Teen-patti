import type { Ack, Session } from '../../../server/src/protocol';
import { REACTIONS } from '../../../server/src/protocol';
import { RuleError } from '../../../server/src/game/hand';
import { Room, type Connection } from '../../../server/src/room';
import { actionSchema, chatSchema, createSchema, joinSchema, limiter } from '../../../server/src/validate';
import { SOLO_CODE } from '../lib/mode';
import { useStore } from '../lib/store';
import { seatBot } from './bots';
import { randomInt } from './crypto';
import * as live from './live';

/**
 * Stands in for the Socket.IO connection in the one-page build. The real server
 * Room runs in the browser of whoever opens the table:
 *   • against the computer: here, with bots in the other seats
 *   • with friends, as host: here, with friends connected through live.ts
 *   • with friends, as guest: in the host's browser; we just send requests
 */
type Fn = (...args: any[]) => void;
type Reply = Ack<any>;
const handlers = new Map<string, Fn>();
const fire = (event: string, ...args: unknown[]) => handlers.get(event)?.(...args);
const bad = (error: string): Reply => ({ ok: false, code: 'BAD_REQUEST', error });

let room: Room | null = null; // set when the table runs here
let hosting = false;
let me = '';
let sweeper = 0;
let unwatch: (() => void) | null = null;
let farewell = 0;
let guestAt = ''; // code of a friend's table we're sitting at

// ───────────────────────── a table that runs here ─────────────────────────

const local: Connection = {
  // Copied and deferred like a network message, so the page never shares live objects.
  send: (event, ...args) => { const copy = structuredClone(args); queueMicrotask(() => fire(event, ...copy)); },
};

function guarded(fn: () => Reply): Reply {
  try {
    return fn();
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, code: 'RULE', error: e.message };
    console.error(e);
    return bad('Something went wrong. Please try again.');
  }
}

function closeTable(): void {
  clearInterval(sweeper);
  if (hosting) {
    for (const g of guests.values()) if (g.id) g.conn.send('bye', { reason: 'closed' });
    guests.clear();
    live.stopHosting();
  }
  hosting = false;
  room?.close();
  room = null;
}

function openTable(raw: unknown, solo: boolean): Reply {
  return guarded(() => {
    const p = createSchema.safeParse(raw);
    if (!p.success) return bad('Enter a name first');
    leaveAny();
    const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const code = solo ? SOLO_CODE : Array.from({ length: 6 }, () => letters[randomInt(letters.length)]).join('');
    const r = (room = new Room(code));
    r.settings = { ...r.settings, turnSeconds: 30 };
    const m = r.join(p.data, local);
    me = m.id;
    if (solo) {
      for (let i = 0; i < useStore.getState().rivals; i++) seatBot(r);
      for (const x of r.members.values()) x.ready = true;
      r.act(me, { type: 'start' });
    } else {
      hosting = true;
      live.startHosting({ request: guestRequest, gone, back });
      const post = () => live.advertise({ code, host: m.name, seats: [...r.members.values()].filter((x) => x.seat !== null).length });
      post();
      let last = 1;
      sweeper = window.setInterval(() => {
        r.tick();
        const n = r.members.size;
        if (n !== last) { last = n; post(); }
      }, 1500);
    }
    return { ok: true, code, token: '', playerId: me } satisfies Reply & Session;
  });
}

// ───────────────────────── friends connected to us ─────────────────────────

interface Guest { id: string; token: string; conn: Connection; allow: () => boolean; allowChat: () => boolean }
const guests = new Map<string, Guest>();

function guestRequest(peer: string, body: any): Reply {
  let g = guests.get(peer);
  if (!g) {
    const conn: Connection = {
      send: (event, ...args) => {
        live.sendTo(peer, { ev: event, args: structuredClone(args) });
        if (event === 'bye') guests.get(peer)!.id = '';
      },
    };
    guests.set(peer, (g = { id: '', token: '', conn, allow: limiter(15, 8), allowChat: limiter(5, 1) }));
  }
  const guest = g;
  return guarded(() => {
    if (!room) return { ok: false, code: 'NO_ROOM', error: 'That table has closed' };
    if (!guest.allow()) return { ok: false, code: 'BUSY', error: 'Slow down a little' };
    switch (body?.op) {
      case 'join': {
        const p = joinSchema.safeParse(body.arg);
        if (!p.success) return bad('Check your name and the code');
        if (p.data.code !== room.code) return { ok: false, code: 'NO_ROOM', error: 'That table has closed' };
        if (guest.id && !p.data.token) room.leave(guest.id);
        const m = p.data.token ? room.rejoin(p.data.token, guest.conn) : room.join(p.data, guest.conn);
        if (!m) return { ok: false, code: 'SESSION_EXPIRED', error: 'Your old seat is gone. Join again.' };
        guest.id = m.id;
        guest.token = m.token;
        return { ok: true, code: room.code, token: m.token, playerId: m.id };
      }
      case 'action': {
        const a = actionSchema.safeParse(body.arg);
        if (!guest.id || !a.success) return bad('That move was not understood');
        room.act(guest.id, a.data);
        return { ok: true };
      }
      case 'leave':
        if (guest.id) room.leave(guest.id);
        guest.id = '';
        return { ok: true };
      case 'chat': {
        const t = chatSchema.safeParse(body.arg);
        if (guest.id && t.success && t.data && guest.allowChat()) room.chatFrom(guest.id, t.data);
        return { ok: true };
      }
      case 'react':
        if (guest.id) room.react(guest.id, String(body.arg));
        return { ok: true };
    }
    return bad('Unknown request');
  });
}
function gone(peer: string): void {
  const g = guests.get(peer);
  if (g?.id) room?.disconnect(g.id, g.conn);
}
function back(peer: string): void {
  const g = guests.get(peer);
  if (g?.id) room?.rejoin(g.token, g.conn);
}

// ───────────────────────── sitting at a friend's table ─────────────────────────

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function joinFriend(arg: { code: string }): Promise<Reply> {
  if (!(await live.connect)) return bad('This page can’t connect to friends here');
  const code = String(arg.code).toUpperCase();
  let t = live.findTable(code);
  for (let i = 0; !t && i < 12; i++) { await wait(400); t = live.findTable(code); }
  if (!t) return { ok: false, code: 'NO_ROOM', error: `No open table with code ${code}. The host must have this page open.` };
  if (room) closeTable();
  live.follow(t.peer, (m) => {
    fire(m.ev, ...m.args);
    if (m.ev === 'bye') endGuest();
  });
  const r = await live.ask({ op: 'join', arg });
  if (r.ok && !unwatch) {
    guestAt = code;
    unwatch = live.watchHost(
      () => {
        fire('disconnect');
        farewell = window.setTimeout(() => { fire('connect'); fire('bye', { reason: 'closed' }); endGuest(); }, 20_000);
      },
      () => { clearTimeout(farewell); fire('connect'); },
    );
  }
  return r;
}
function endGuest(): void {
  guestAt = '';
  clearTimeout(farewell);
  unwatch?.();
  unwatch = null;
}
function leaveAny(): Reply {
  if (room) closeTable();
  else if (guestAt) { void live.ask({ op: 'leave' }).catch(() => {}); endGuest(); }
  return { ok: true };
}

/** Host only: fill an empty seat with a computer player. */
export function addBot(): void {
  if (room && hosting) seatBot(room);
}

async function call(op: string, arg: any): Promise<Reply> {
  if (op === 'create') {
    const solo = useStore.getState().vsComputer;
    if (!solo && !(await live.connect)) return bad('This page can’t connect to friends here');
    return openTable(arg, solo);
  }
  if (op === 'join') return joinFriend(arg);
  if (op === 'leave') return leaveAny();
  if (!room) return live.ask({ op, arg });
  const r = room;
  return guarded(() => {
    if (op === 'action') r.act(me, arg);
    if (op === 'chat' && arg.trim()) r.chatFrom(me, arg.trim().slice(0, 200));
    if (op === 'react' && REACTIONS.includes(arg)) r.react(me, arg);
    return { ok: true };
  });
}

export const socket = {
  on(event: string, fn: Fn) {
    handlers.set(event, fn);
    if (event === 'connect') queueMicrotask(fn);
  },
  timeout: () => ({ emitWithAck: (event: string, arg?: unknown) => call(event, arg) }),
  emit(event: string, arg: string) { void call(event, arg).catch(() => {}); },
};
