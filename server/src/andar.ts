import { randomInt, randomUUID } from 'node:crypto';
import { RuleError } from './game/hand.js';
import { ANDAR_CHIPS as CHIPS, ANDAR_PAYS as PAYS } from './protocol.js';
import type { AndarAction, AndarView, Card, Side, Spot, Suit } from './protocol.js';
import type { Connection } from './room.js';

/**
 * ANDAR BAHAR. One card, the joker, is turned up. Cards are then dealt in turn to
 * Andar (inside) and Bahar (outside) until one matches the joker's rank. Everybody
 * plays the dealer, so there are no secrets to keep except the cards still in the
 * deck: those never leave this class until they are dealt.
 */
export { PAYS };
export const START = 2000;
const MAX_PLAYERS = 8;
const OTHERS_MS = 12_000; // once somebody is ready, how long the rest get
const NEXT_MS = 7_000;

export const spotFor = (dealt: number): Spot => (dealt <= 5 ? 'c5' : dealt <= 10 ? 'c10' : dealt <= 20 ? 'c20' : 'c21');

interface Player {
  id: string; token: string; name: string; avatar: number; conn: Connection | null; goneAt: number;
  chips: number; bets: Partial<Record<Spot, number>>; last: Partial<Record<Spot, number>>; ready: boolean; won: number; topUps: number;
}
const total = (b: Partial<Record<Spot, number>>) => Object.values(b).reduce((n, x) => n + x, 0);

export class AndarTable {
  readonly players = new Map<string, Player>();
  phase: AndarView['phase'] = 'bet';
  round = 0;
  emptySince = Infinity;
  private deck: Card[] = [];
  private joker!: Card;
  private andar: Card[] = [];
  private bahar: Card[] = [];
  private winner: Side | null = null;
  private history: Side[] = [];
  private closesAt: number | null = null;
  private nextAt: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(readonly code: string, private pick: (max: number) => number = randomInt) {
    this.newRound();
  }

  get online(): number { return [...this.players.values()].filter((p) => p.conn).length; }
  get hasPeople(): boolean { return this.players.size > 0; }

  join(p: { name: string; avatar: number }, conn: Connection): Player {
    if (this.players.size >= MAX_PLAYERS) throw new RuleError('This table is full');
    const names = new Set([...this.players.values()].map((x) => x.name.toLowerCase()));
    let name = p.name;
    for (let i = 2; names.has(name.toLowerCase()); i++) name = `${p.name.slice(0, 11)} ${i}`;
    const me: Player = { id: randomUUID(), token: randomUUID(), name, avatar: p.avatar, conn, goneAt: 0, chips: START, bets: {}, last: {}, ready: false, won: 0, topUps: 0 };
    this.players.set(me.id, me);
    this.emptySince = Infinity;
    this.scheduleNext();
    this.send();
    return me;
  }
  rejoin(token: string, conn: Connection): Player | null {
    const me = [...this.players.values()].find((p) => p.token === token);
    if (!me) return null;
    const old = me.conn;
    me.conn = conn;
    if (old && old !== conn) old.send('bye', { reason: 'replaced' });
    this.emptySince = Infinity;
    this.scheduleNext();
    this.send();
    return me;
  }
  disconnect(id: string, conn: Connection): void {
    const p = this.players.get(id);
    if (!p || p.conn !== conn) return;
    p.conn = null;
    p.goneAt = Date.now();
    if (!this.online) this.emptySince = Date.now();
    this.maybeDeal();
    this.send();
  }
  /** With company the next round starts by itself, so nobody waits on one person. */
  private scheduleNext(): void {
    if (this.phase !== 'done' || this.nextAt || this.online < 2) return;
    this.nextAt = Date.now() + NEXT_MS;
    this.timer = setTimeout(() => this.newRound(), NEXT_MS);
  }
  leave(id: string): void {
    this.players.delete(id);
    if (!this.online) this.emptySince = Date.now();
    this.maybeDeal();
    this.send();
  }
  close(): void {
    clearTimeout(this.timer);
    for (const p of this.players.values()) p.conn?.send('bye', { reason: 'closed' });
    this.players.clear();
  }
  /** People who dropped out and never came back give up their seat. */
  tick(now = Date.now()): void {
    for (const p of this.players.values()) if (!p.conn && now - p.goneAt > 5 * 60_000) this.leave(p.id);
  }

  act(id: string, a: AndarAction): void {
    const p = this.players.get(id);
    if (!p) throw new RuleError('You are not at this table');
    if (a.type === 'next') {
      if (this.phase !== 'done') return;
      if (this.online > 1) throw new RuleError('The next round starts by itself');
      return this.newRound();
    }
    if (a.type === 'rebuy') {
      if (p.chips >= CHIPS[0] || total(p.bets)) throw new RuleError('You still have chips to play');
      p.chips += START;
      p.topUps++;
      return this.send();
    }
    if (this.phase !== 'bet') throw new RuleError('No more bets this round');
    if (a.type === 'clear') {
      p.chips += total(p.bets);
      p.bets = {};
      p.ready = false;
    } else if (a.type === 'bet') {
      if (p.ready) throw new RuleError('Your bets are in. Clear them to change your mind');
      if (!CHIPS.includes(a.amount)) throw new RuleError('There is no such chip');
      if (a.amount > p.chips) throw new RuleError('Not enough chips');
      p.chips -= a.amount;
      p.bets[a.spot] = (p.bets[a.spot] ?? 0) + a.amount;
    } else if (a.type === 'repeat') {
      const again = total(p.last);
      if (p.ready || !again) throw new RuleError('Nothing to repeat');
      if (again > p.chips + total(p.bets)) throw new RuleError('Not enough chips for the same again');
      p.chips += total(p.bets) - again;
      p.bets = { ...p.last };
    } else if (a.type === 'ready') {
      if (!total(p.bets) && this.online < 2) throw new RuleError('Place a chip first');
      p.ready = true;
      this.maybeDeal();
    }
    this.send();
  }

  private newRound(): void {
    clearTimeout(this.timer);
    this.round++;
    this.deck = (['S', 'H', 'D', 'C'] as Suit[]).flatMap((suit) => Array.from({ length: 13 }, (_, i) => ({ rank: i + 2, suit }) as Card));
    for (let i = this.deck.length - 1; i > 0; i--) {
      const j = this.pick(i + 1);
      [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]];
    }
    this.joker = this.deck.pop()!;
    this.andar = [];
    this.bahar = [];
    this.winner = null;
    this.closesAt = this.nextAt = null;
    this.phase = 'bet';
    for (const p of this.players.values()) Object.assign(p, { bets: {}, ready: false, won: 0 });
    this.send();
  }

  private maybeDeal(): void {
    if (this.phase !== 'bet') return;
    const here = [...this.players.values()].filter((p) => p.conn);
    const ready = here.filter((p) => p.ready);
    if (!ready.length) return;
    if (ready.length === here.length) return this.startDeal();
    if (this.closesAt) return;
    this.closesAt = Date.now() + OTHERS_MS;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.startDeal(), OTHERS_MS);
  }
  private startDeal(): void {
    clearTimeout(this.timer);
    this.closesAt = null;
    this.phase = 'deal';
    for (const p of this.players.values()) if (total(p.bets)) p.last = { ...p.bets };
    this.send();
    this.timer = setTimeout(() => this.dealOne(), 1500);
  }
  private dealOne(): void {
    const side: Side = this.andar.length === this.bahar.length ? 'andar' : 'bahar';
    const card = this.deck.pop()!;
    this[side].push(card);
    if (card.rank === this.joker.rank) return this.settle(side);
    this.send();
    // It starts slowly and gathers pace, so a long run never drags.
    this.timer = setTimeout(() => this.dealOne(), Math.max(270, 720 - (this.andar.length + this.bahar.length) * 38));
  }
  private settle(side: Side): void {
    const count = spotFor(this.andar.length + this.bahar.length);
    this.winner = side;
    this.phase = 'done';
    this.history = [...this.history.slice(-17), side];
    for (const p of this.players.values()) {
      p.won = Math.round((p.bets[side] ?? 0) * PAYS[side]) + Math.round((p.bets[count] ?? 0) * PAYS[count]);
      p.chips += p.won;
    }
    this.scheduleNext();
    this.send();
  }

  viewFor(id: string): AndarView {
    return {
      code: this.code, phase: this.phase, round: this.round, joker: this.joker, andar: [...this.andar], bahar: [...this.bahar],
      winner: this.winner, count: this.winner && spotFor(this.andar.length + this.bahar.length), closesAt: this.closesAt, nextAt: this.nextAt, history: [...this.history], youId: id, now: Date.now(),
      players: [...this.players.values()].map((p) => ({
        id: p.id, name: p.name, avatar: p.avatar, chips: p.chips, bets: { ...p.bets }, ready: p.ready, won: p.won, topUps: p.topUps,
        connected: !!p.conn, canRepeat: total(p.last) > 0,
      })),
    };
  }
  private send(): void {
    for (const p of this.players.values()) p.conn?.send('andar', this.viewFor(p.id));
  }
}
