import type { Ack, Action, RoomView, Session } from '../../../server/src/protocol';
import { REACTIONS } from '../../../server/src/protocol';
import { RuleError } from '../../../server/src/game/hand';
import { Room, type Connection } from '../../../server/src/room';
import { useStore } from '../lib/store';
import { BOTS, decide, type Style } from './bots';

/**
 * Stands in for the Socket.IO connection by running the real server Room right
 * here in the page, with computer players in the other seats.
 */
type Fn = (...args: any[]) => void;
const handlers = new Map<string, Fn>();
let room: Room | null = null;
let me = '';
let closed = 0; // bumped on leaving, so bots from an old table stop

const you: Connection = {
  // Deferred like a real network message, so state never changes mid-render.
  // Copied like one too, or the page would share live arrays with the room.
  send: (event, ...args) => { const copy = structuredClone(args); queueMicrotask(() => handlers.get(event)?.(...copy)); },
};

function seatBot(r: Room, s: Style): void {
  const game = closed;
  let thinkingAbout = '';
  let id = '';
  const later = (ms: number, fn: () => void) => setTimeout(() => {
    if (game !== closed) return;
    try { fn(); } catch (e) { if (!(e instanceof RuleError)) throw e; }
  }, ms);

  const onState = (view: RoomView) => {
    id ||= view.youId;
    const mine = view.players.find((p) => p.id === id)!;
    if (view.phase === 'lobby') {
      if (!mine.ready) later(300 + Math.random() * 900, () => r.act(id, { type: 'ready', ready: true }));
      return;
    }
    if (view.phase === 'result' && mine.chips < view.settings.boot && view.settings.allowRebuy) {
      later(2500, () => { if (r.viewFor(id).players.find((p) => p.id === id)!.chips < r.settings.boot) r.act(id, { type: 'rebuy' }); });
    }
    if (view.phase === 'result' && view.result?.winners.some((w) => w.id === id)) {
      const key = `won${view.handNo}`;
      if (thinkingAbout !== key && Math.random() < 0.4) later(2400, () => r.react(id, REACTIONS[[0, 1, 5, 7][Math.floor(Math.random() * 4)]]));
      thinkingAbout = key;
    }
    if (view.phase !== 'hand' || view.turn?.playerId !== id) return;
    const key = `${view.handNo}:${view.turn.turnId}:${mine.status}`;
    if (key === thinkingAbout) return;
    thinkingAbout = key;
    const dealing = view.turn.turnId === 1 ? 2200 : 0;
    later(dealing + 900 + Math.random() * 1500, () => {
      const move = decide(r.viewFor(id), s);
      if (move) r.act(id, move);
    });
  };
  r.join({ name: s.name, avatar: s.avatar }, {
    send: (event, ...args) => { if (event === 'state') onState((args[0] as { view: RoomView }).view); },
  });
}

function run<T extends object>(fn: () => T): Ack<T> {
  try {
    return { ok: true, ...fn() };
  } catch (e) {
    if (e instanceof RuleError) return { ok: false, code: 'RULE', error: e.message };
    throw e;
  }
}

function leave(): void {
  closed++;
  room?.close();
  room = null;
}

const calls: Record<string, (arg?: any) => Ack<any>> = {
  create: (p: { name: string; avatar: number }) => run<Session>(() => {
    leave();
    const r = (room = new Room('SOLO'));
    r.settings = { ...r.settings, turnSeconds: 30 };
    me = r.join(p, you).id;
    const { rivals } = useStore.getState();
    for (const b of [...BOTS].sort(() => Math.random() - 0.5).slice(0, rivals)) {
      seatBot(r, b.name.toLowerCase() === p.name.toLowerCase() ? { ...b, name: 'Arjun' } : b);
    }
    for (const m of r.members.values()) m.ready = true;
    r.act(me, { type: 'start' });
    return { code: 'SOLO', token: '', playerId: me };
  }),
  leave: () => run(() => { leave(); return {}; }),
  action: (a: Action) => run(() => {
    if (!room) throw new RuleError('The game is over');
    room.act(me, a);
    return {};
  }),
};

export const socket = {
  on(event: string, fn: Fn) {
    handlers.set(event, fn);
    if (event === 'connect') queueMicrotask(fn);
  },
  timeout: () => ({ emitWithAck: async (event: string, arg?: unknown) => calls[event](arg) }),
  emit(event: string, arg: string) {
    if (event === 'react') room?.react(me, arg);
  },
};
