import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { Ack, Action, ClientToServer, GameEvent, RoomView, ServerToClient, Session } from '../src/protocol.js';

/** Real sockets against a real server. */
let app: ReturnType<typeof createApp>;
let url: string;
const open: Bot[] = [];

class Bot {
  s: Socket<ServerToClient, ClientToServer> = io(url, { transports: ['websocket'], forceNew: true });
  view!: RoomView;
  events: GameEvent[] = [];
  /** Every message received, verbatim: what someone with dev tools would see */
  raw: { view: RoomView; events: GameEvent[] }[] = [];
  session!: Session;
  bye: string | null = null;
  constructor() {
    open.push(this);
    this.s.on('state', (p) => { this.view = p.view; this.events.push(...p.events); this.raw.push(p); });
    this.s.on('bye', (b) => { this.bye = b.reason; });
  }
  async create(name: string) { this.session = ok(await this.s.emitWithAck('create', { name, avatar: 0 })); return this; }
  async join(code: string, name: string, extra: object = {}) {
    this.session = ok(await this.s.emitWithAck('join', { code, name, avatar: 1, ...extra }));
    return this;
  }
  do = (a: Action) => this.s.emitWithAck('action', a) as Promise<Ack>;
  get me() { return this.view.players.find((p) => p.id === this.view.youId)!; }
  get turnId() { return this.view.turn!.turnId; }
}
function ok<T>(r: Ack<T>): T { if (!r.ok) throw new Error(r.error); return r; }
async function until(fn: () => boolean, ms = 3000) {
  const t = Date.now();
  while (!fn()) { if (Date.now() - t > ms) throw new Error('timed out: ' + fn); await new Promise((r) => setTimeout(r, 10)); }
}
async function start(n: number) {
  const host = await new Bot().create('Host');
  const bots = [host];
  for (let i = 1; i < n; i++) bots.push(await new Bot().join(host.session.code, `P${i}`));
  for (const b of bots.slice(1)) ok(await b.do({ type: 'ready', ready: true }));
  ok(await host.do({ type: 'start' }));
  await until(() => bots.every((b) => b.view?.phase === 'hand'));
  const turn = () => bots.find((b) => b.view.youId === host.view.turn!.playerId)!;
  const sync = () => until(() => bots.every((b) => b.view.turn?.turnId === host.view.turn?.turnId));
  return { host, bots, turn, sync };
}

beforeEach(async () => {
  app = createApp();
  await new Promise<void>((r) => app.http.listen(0, r));
  url = `http://localhost:${(app.http.address() as AddressInfo).port}`;
});
afterEach(async () => { open.splice(0).forEach((b) => b.s.disconnect()); await app.close(); });

it('will not start until everyone is ready, and only for the host', async () => {
  const host = await new Bot().create('Host');
  const p = await new Bot().join(host.session.code.toLowerCase(), 'Guest');
  expect(await host.do({ type: 'start' })).toMatchObject({ ok: false, error: 'Waiting for Guest to be ready' });
  await p.do({ type: 'ready', ready: true });
  expect(await p.do({ type: 'start' })).toMatchObject({ ok: false });
  expect(await host.do({ type: 'start' })).toEqual({ ok: true });
});

it('never sends anyone a card they should not see', async () => {
  const { host, bots, turn } = await start(3);
  const [, seer] = bots;
  // Nobody has looked, so no card at all may have been sent, not even one's own.
  for (const b of bots) expect(JSON.stringify(b.raw)).not.toContain('"suit"');

  ok(await seer.do({ type: 'see' }));
  await until(() => !!seer.me.cards);
  expect(seer.me.cards).toHaveLength(3);
  for (const b of bots.filter((x) => x !== seer)) expect(JSON.stringify(b.raw)).not.toContain('"suit"');

  // Win by packing: the winner's cards stay secret from the others.
  const before = host.view.turn!.turnId;
  ok(await turn().do({ type: 'pack', turnId: before }));
  await until(() => host.view.turn!.turnId !== before);
  ok(await turn().do({ type: 'pack', turnId: host.turnId }));
  await until(() => bots.every((b) => b.view.phase === 'result'));
  for (const b of bots) {
    for (const p of b.view.players) if (p.id !== b.view.youId) expect(p.cards).toBeNull();
  }
});

it('shows side show cards to the two involved and nobody else', async () => {
  const { bots, turn, sync } = await start(3);
  for (const b of bots) ok(await b.do({ type: 'see' }));
  await sync();
  const first = turn();
  ok(await first.do({ type: 'bet', raise: false, turnId: first.turnId }));
  await until(() => turn() !== first); await sync();
  const asker = turn();
  ok(await asker.do({ type: 'sideShow', turnId: asker.turnId }));
  await until(() => !!first.view.sideShow);
  ok(await first.do({ type: 'sideShowReply', accept: true, turnId: first.turnId }));
  const third = bots.find((b) => b !== first && b !== asker)!;
  for (const b of bots) await until(() => b.events.some((e) => e.type === 'sideshow' && e.stage === 'accepted'));
  expect(asker.events.some((e) => e.type === 'sideshowReveal')).toBe(true);
  expect(first.events.some((e) => e.type === 'sideshowReveal')).toBe(true);
  expect(third.events.some((e) => e.type === 'sideshowReveal')).toBe(false);
});

it('gives a dropped player the same seat, chips and cards back', async () => {
  const { host, bots } = await start(2);
  const p = bots[1];
  ok(await p.do({ type: 'see' }));
  await until(() => !!p.me.cards);
  const { cards, seat, chips } = p.me;
  p.s.disconnect();
  await until(() => host.view.players.some((x) => !x.connected));
  const again = await new Bot().join(p.session.code, 'whatever', { token: p.session.token });
  await until(() => !!again.view);
  expect(again.me).toMatchObject({ id: p.session.playerId, name: 'P1', cards, seat, chips });
});

it('ignores a repeated click from an earlier turn', async () => {
  const { host, turn } = await start(2);
  const b = turn();
  const turnId = host.turnId;
  const [x, y] = await Promise.all([b.do({ type: 'bet', raise: false, turnId }), b.do({ type: 'bet', raise: false, turnId })]);
  expect([x.ok, y.ok]).toEqual([true, false]);
});

it('seats a late joiner for the next hand and a seventh person as a spectator', async () => {
  const { host, bots } = await start(5);
  const sixth = await new Bot().join(host.session.code, 'Late');
  const seventh = await new Bot().join(host.session.code, 'Watcher');
  await until(() => !!sixth.view && !!seventh.view);
  expect(sixth.me).toMatchObject({ seat: 5, status: 'waiting', hasCards: false });
  expect(seventh.me.seat).toBeNull();
  expect(bots).toHaveLength(5);
});

it('ends the hand when a player leaves, and lets the host remove people', async () => {
  const { host, bots } = await start(2);
  await bots[1].s.emitWithAck('leave');
  await until(() => host.view.phase === 'result');
  expect(host.view.result!.winners[0].id).toBe(host.view.youId);
  expect(host.view.result!.nextHandAt).toBeNull();
  const again = await new Bot().join(host.session.code, 'Back');
  await until(() => host.view.result!.nextHandAt !== null); // resumes by itself
  ok(await host.do({ type: 'kick', playerId: again.session.playerId }));
  await until(() => again.bye === 'kicked');
});

it('packs a player whose clock runs out', async () => {
  const { host } = await start(2);
  const room = [...app.rooms.values()][0] as unknown as { onTimeout(t: string): void; armedTurn: string };
  const slow = host.view.turn!.playerId;
  room.onTimeout(room.armedTurn);
  await until(() => host.view.phase === 'result');
  expect(host.view.result!.winners[0].id).not.toBe(slow);
});

it('shrugs off malformed input', async () => {
  const b = await new Bot().create('Host');
  const raw = b.s as unknown as Socket;
  for (const junk of [null, 5, {}, { type: 'bet' }, { type: 'settings', settings: { boot: -5 } }]) {
    expect(await raw.emitWithAck('action', junk)).toMatchObject({ ok: false });
  }
  expect(await raw.emitWithAck('join', { code: 'NOPE' })).toMatchObject({ ok: false });
  raw.emit('action', { type: 'start' }); // no ack callback
  raw.emit('chat', { evil: true });
  expect(await b.do({ type: 'ready', ready: true })).toEqual({ ok: true });
});

it('keeps a leaderboard that adds up, through top-ups and people leaving', async () => {
  const { host, bots, turn, sync } = await start(3);
  for (let i = 0; i < 2; i++) { const b = turn(); const id = b.turnId; ok(await b.do({ type: 'pack', turnId: id })); if (i === 0) { await until(() => host.view.turn?.turnId !== id); await sync(); } }
  await until(() => bots.every((b) => b.view.phase === 'result'));
  const top = host.view.board[0];
  expect(top).toMatchObject({ net: 20, won: 1, played: 1, streak: 1, biggestPot: 30 });
  expect(host.view.history).toMatchObject([{ handNo: 1, pot: 30, winners: [top.name], reason: 'last-standing', handName: null }]);

  const p = bots[1];
  const net = p.view.board.find((r) => r.id === p.session.playerId)!.net;
  expect(await p.do({ type: 'topUp', playerId: p.session.playerId })).toMatchObject({ ok: false });
  ok(await host.do({ type: 'topUp', playerId: p.session.playerId }));
  await until(() => host.view.board.some((r) => r.topUps === 1));
  expect(host.view.board.find((r) => r.id === p.session.playerId)).toMatchObject({ net, chips: 4000 + net });
  await p.s.emitWithAck('leave');
  await until(() => host.view.board.some((r) => r.left));
  expect(host.view.board).toHaveLength(3);
  expect(host.view.board.reduce((s, r) => s + r.net, 0)).toBe(0);
});

it('keeps a top-up given to someone who has packed mid-hand', async () => {
  const { host, bots, turn, sync } = await start(3);
  const b = turn();
  const id = b.turnId;
  ok(await b.do({ type: 'pack', turnId: id }));
  await until(() => host.view.turn?.turnId !== id); await sync();
  ok(await host.do({ type: 'topUp', playerId: b.session.playerId }));
  const c = turn();
  ok(await c.do({ type: 'bet', raise: false, turnId: c.turnId }));
  await until(() => c.me.chips === 1980 && bots.every((x) => x.view.pot === 40));
  expect(b.me.chips).toBe(3990);
});

it('deals straight in against the computer, which plays on its own', async () => {
  const b = new Bot();
  b.session = ok(await b.s.emitWithAck('create', { name: 'Ansh', avatar: 0, rivals: 5 }));
  await until(() => b.view?.phase === 'hand');
  expect(b.view.players.filter((p) => p.bot)).toHaveLength(5);
  expect(JSON.stringify(b.raw)).not.toContain('"suit"');
  // First to act sits left of the dealer; let the computer get at least one move in.
  if (b.view.turn!.playerId === b.view.youId) ok(await b.do({ type: 'bet', raise: false, turnId: b.turnId }));
  const from = b.view.turn!.turnId;
  await until(() => (b.view.turn?.turnId ?? 99) > from + 1, 12_000);

  // A friend arriving at a full table gets a seat; a computer player makes way.
  const friend = await new Bot().join(b.session.code, 'Aakarshan');
  await until(() => !!friend.view);
  expect(friend.me.seat).not.toBeNull();
  expect(friend.view.players.filter((p) => p.bot)).toHaveLength(4);

  // With no people left, the computer players must not keep the room alive.
  friend.s.disconnect();
  b.s.disconnect();
  const room = [...app.rooms.values()][0];
  await until(() => [...room.members.values()].filter((m) => m.conn).length === 4);
  const since = room.emptySince;
  room.tick(Date.now() + 5000);
  expect(room.emptySince).toBe(since);
  expect([...room.members.values()].find((m) => m.id === room.hostId)?.bot).toBe(false);
}, 20_000);
