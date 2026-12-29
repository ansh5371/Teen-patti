import { randomInt } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { AndarTable } from './andar.js';
import { RuleError } from './game/hand.js';
import type { Ack, ClientToServer, ErrorCode, ServerToClient, Session } from './protocol.js';
import { Room, type Connection } from './room.js';
import { actionSchema, andarSchema, chatSchema, createSchema, joinSchema, limiter } from './validate.js';

// No I, L, O, 0 or 1, so codes survive being read out over a phone call.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const EMPTY_ROOM_MS = 15 * 60_000;

export interface AppOptions {
  clientOrigin?: string;
  maxRooms?: number;
}

export function createApp({ clientOrigin, maxRooms = 500 }: AppOptions = {}) {
  const rooms = new Map<string, Room>();
  const tables = new Map<string, AndarTable>();
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer'); // room links are invitations, so don't leak them
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'none'",
    );
    next();
  });
  app.get('/healthz', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, rooms: rooms.size + tables.size });
  });

  // In production this one process also serves the built client.
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
  if (existsSync(dist)) {
    app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(dist));
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      res.sendFile(path.join(dist, 'index.html')); // /r/ABC123 and friends
    });
  }

  const http = createServer(app);
  const io = new Server<ClientToServer, ServerToClient>(http, {
    cors: clientOrigin ? { origin: clientOrigin.split(',') } : undefined,
    maxHttpBufferSize: 10_000,
    pingInterval: 10_000,
    pingTimeout: 8_000, // notice a dropped phone within about 18 seconds
  });

  function newCode(): string {
    let code: string;
    do code = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    while (rooms.has(code) || tables.has(code));
    return code;
  }
  function newRoom(): Room {
    const code = newCode();
    const room = new Room(code);
    rooms.set(code, room);
    return room;
  }

  io.on('connection', (socket) => {
    let room: Room | null = null;
    let table: AndarTable | null = null; // at most one of the two
    let me = '';
    const allowAction = limiter(15, 8);
    const allowJoin = limiter(8, 0.5); // makes guessing room codes hopeless
    const allowChat = limiter(5, 1);
    const allowReact = limiter(6, 2);

    const conn: Connection = {
      send: (event, ...args) => {
        socket.emit(event, ...(args as never));
        if (event === 'bye') {
          room = null;
          table = null;
          me = '';
        }
      },
    };
    const fail = (code: ErrorCode, error: string) => ({ ok: false as const, code, error });

    /** Every handler goes through here: bad input or a broken rule becomes a polite error. */
    function reply<T>(ack: unknown, fn: () => Ack<T>): void {
      const respond = typeof ack === 'function' ? (ack as (r: Ack<T>) => void) : () => {};
      try {
        respond(fn());
      } catch (e) {
        if (e instanceof RuleError) return respond(fail('RULE', e.message));
        console.error('Unexpected error', e);
        respond(fail('BAD_REQUEST', 'Something went wrong. Please try again.'));
      }
    }
    function leaveCurrent(): void {
      const at = room ?? table;
      room = null;
      table = null;
      if (at && me) at.leave(me);
      me = '';
    }

    socket.on('create', (raw, ack) => reply<Session>(ack, () => {
      const p = createSchema.safeParse(raw);
      if (!p.success) return fail('BAD_REQUEST', 'Enter a name first');
      if (!allowJoin()) return fail('BUSY', 'Slow down a little');
      if (rooms.size + tables.size >= maxRooms) return fail('BUSY', 'The house is full. Try again soon.');
      leaveCurrent();
      if (p.data.game === 'andar') {
        table = new AndarTable(newCode());
        tables.set(table.code, table);
        const m = table.join(p.data, conn);
        me = m.id;
        return { ok: true, code: table.code, token: m.token, playerId: m.id };
      }
      room = newRoom();
      if (p.data.variant) room.settings = { ...room.settings, variant: p.data.variant };
      const m = room.join(p.data, conn);
      me = m.id;
      if (p.data.rivals) room.playComputer(m.id, p.data.rivals);
      return { ok: true, code: room.code, token: m.token, playerId: m.id };
    }));

    socket.on('join', (raw, ack) => reply<Session>(ack, () => {
      const p = joinSchema.safeParse(raw);
      if (!p.success) return fail('BAD_REQUEST', 'Check your name and the 6-character code');
      if (!allowJoin()) return fail('BUSY', 'Slow down a little');
      const other = tables.get(p.data.code);
      if (other) {
        const back = p.data.token ? other.rejoin(p.data.token, conn) : null;
        if (p.data.token && !back) return fail('SESSION_EXPIRED', 'Your old seat is gone. Join again.');
        if (!back) leaveCurrent();
        const m = back ?? other.join(p.data, conn);
        room = null;
        table = other;
        me = m.id;
        return { ok: true, code: other.code, token: m.token, playerId: m.id };
      }
      const target = rooms.get(p.data.code);
      if (!target) return fail('NO_ROOM', `No table with code ${p.data.code}`);
      if (p.data.token) {
        const m = target.rejoin(p.data.token, conn);
        if (!m) return fail('SESSION_EXPIRED', 'Your old seat is gone. Join again.');
        room = target;
        me = m.id;
        return { ok: true, code: target.code, token: m.token, playerId: m.id };
      }
      leaveCurrent();
      const m = target.join(p.data, conn);
      room = target;
      me = m.id;
      return { ok: true, code: target.code, token: m.token, playerId: m.id };
    }));

    socket.on('action', (raw, ack) => reply<object>(ack, () => {
      if (!room) return fail('SESSION_EXPIRED', 'You are not at a table');
      if (!allowAction()) return fail('BUSY', 'Slow down a little');
      const a = actionSchema.safeParse(raw);
      if (!a.success) return fail('BAD_REQUEST', 'That move was not understood');
      room.act(me, a.data);
      return { ok: true };
    }));

    socket.on('andarAct', (raw, ack) => reply<object>(ack, () => {
      if (!table) return fail('SESSION_EXPIRED', 'You are not at a table');
      if (!allowAction()) return fail('BUSY', 'Slow down a little');
      const a = andarSchema.safeParse(raw);
      if (!a.success) return fail('BAD_REQUEST', 'That move was not understood');
      table.act(me, a.data);
      return { ok: true };
    }));

    socket.on('leave', (ack) => reply<object>(ack, () => {
      leaveCurrent();
      return { ok: true };
    }));

    socket.on('chat', (raw) => {
      const t = chatSchema.safeParse(raw);
      if (room && t.success && t.data && allowChat()) room.chatFrom(me, t.data);
    });
    socket.on('react', (raw) => {
      if (room && typeof raw === 'string' && allowReact()) room.react(me, raw);
    });
    socket.on('disconnect', () => (room ?? table)?.disconnect(me, conn));
  });

  // One log line whenever the number of tables or people changes, so it's easy to
  // tell whether a restart would interrupt anybody. No names or codes.
  let lastCount = '';
  const sweeper = setInterval(() => {
    const now = Date.now();
    const people = [...rooms.values()].reduce((n, r) => n + [...r.members.values()].filter((m) => m.conn && !m.bot).length, 0)
      + [...tables.values()].reduce((n, t) => n + t.online, 0);
    const count = `Open tables: ${rooms.size + tables.size}, people connected: ${people}`;
    if (count !== lastCount) console.log((lastCount = count));
    for (const [code, r] of rooms) {
      r.tick(now);
      if (now - r.emptySince > EMPTY_ROOM_MS || !r.hasPeople) {
        r.close();
        rooms.delete(code);
      }
    }
    for (const [code, t] of tables) {
      t.tick(now);
      if (now - t.emptySince > EMPTY_ROOM_MS || !t.hasPeople) {
        t.close();
        tables.delete(code);
      }
    }
  }, 5000);

  return {
    http,
    rooms,
    async close() {
      clearInterval(sweeper);
      for (const r of [...rooms.values(), ...tables.values()]) r.close();
      await io.close();
    },
  };
}
