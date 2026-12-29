import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AndarTable, PAYS, spotFor, START } from '../src/andar.js';
import type { AndarView } from '../src/protocol.js';

/** Takes a seat and keeps the newest view that seat was sent. */
function sit(t: AndarTable, name: string) {
  const seen: AndarView[] = [];
  const conn = { send: (e: string, v: unknown) => { if (e === 'andar') seen.push(v as AndarView); } } as never;
  const p = t.join({ name, avatar: 0 }, conn);
  return { id: p.id, token: p.token, conn, seen, get v() { return seen.at(-1)!; }, get me() { return seen.at(-1)!.players.find((x) => x.id === p.id)!; } };
}
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const finish = (v: () => AndarView) => { for (let i = 0; i < 80 && v().phase !== 'done'; i++) vi.advanceTimersByTime(1500); };

describe('Andar Bahar', () => {
  it('deals to Andar first, takes turns, and stops at the first match', () => {
    for (let n = 0; n < 60; n++) {
      const t = new AndarTable('AAAAAA');
      const a = sit(t, 'Ansh');
      t.act(a.id, { type: 'bet', spot: 'andar', amount: 100 });
      t.act(a.id, { type: 'ready' });
      finish(() => a.v);
      const { andar, bahar, joker, winner } = a.v;
      expect(andar.length - bahar.length).toBe(winner === 'andar' ? 1 : 0);
      const cards = [...andar, ...bahar];
      expect(cards.filter((c) => c.rank === joker.rank)).toHaveLength(1);
      expect((winner === 'andar' ? andar : bahar).at(-1)!.rank).toBe(joker.rank);
      expect(new Set([joker, ...cards].map((c) => `${c.rank}${c.suit}`)).size).toBe(cards.length + 1);
      expect(a.me.chips).toBe(winner === 'andar' ? START - 100 + 190 : START - 100);
      t.close();
    }
  });
  it('pays every kind of bet what the table says', () => {
    const t = new AndarTable('AAAAAA');
    const a = sit(t, 'Ansh');
    for (const spot of ['andar', 'bahar', 'c5', 'c10', 'c20', 'c21'] as const) t.act(a.id, { type: 'bet', spot, amount: 100 });
    t.act(a.id, { type: 'ready' });
    finish(() => a.v);
    expect(a.v.count).toBe(spotFor(a.v.andar.length + a.v.bahar.length));
    expect(a.me.won).toBe(Math.round(100 * PAYS[a.v.winner!] + 100 * PAYS[a.v.count!]));
    expect(a.me.chips).toBe(START - 600 + a.me.won);
    t.close();
  });
  it('keeps every bet slightly in the house’s favour, and never by much', () => {
    const c3 = (n: number) => (n * (n - 1) * (n - 2)) / 6;
    const first = (k: number) => ((51 - k) * (50 - k)) / 2 / c3(51); // the match is the k-th card
    const odds = { andar: 0, bahar: 0, c5: 0, c10: 0, c20: 0, c21: 0 };
    for (let k = 1; k <= 49; k++) { odds[k % 2 ? 'andar' : 'bahar'] += first(k); odds[spotFor(k)] += first(k); }
    for (const [spot, p] of Object.entries(odds)) {
      const back = p * PAYS[spot as keyof typeof PAYS];
      expect(back, spot).toBeGreaterThan(0.94);
      expect(back, spot).toBeLessThan(1);
    }
  });
  it('refuses chips you do not have, bets after ready, and bets during the deal', () => {
    const t = new AndarTable('AAAAAA');
    const a = sit(t, 'Ansh');
    t.act(a.id, { type: 'bet', spot: 'bahar', amount: 1000 });
    t.act(a.id, { type: 'bet', spot: 'bahar', amount: 1000 });
    expect(() => t.act(a.id, { type: 'bet', spot: 'andar', amount: 10 })).toThrow('Not enough');
    expect(() => t.act(a.id, { type: 'bet', spot: 'andar', amount: 7 })).toThrow('no such chip');
    expect(() => t.act(a.id, { type: 'rebuy' })).toThrow('still have chips');
    t.act(a.id, { type: 'clear' });
    expect(a.me.chips).toBe(START);
    expect(() => t.act(a.id, { type: 'ready' })).toThrow('Place a chip');
    t.act(a.id, { type: 'bet', spot: 'andar', amount: 50 });
    t.act(a.id, { type: 'ready' });
    expect(() => t.act(a.id, { type: 'clear' })).toThrow('No more bets');
    t.close();
  });
  it('waits for friends, but not for ever, then starts the next round by itself', () => {
    const t = new AndarTable('AAAAAA');
    const a = sit(t, 'Ansh');
    const b = sit(t, 'Ansh');
    expect(b.me.name).toBe('Ansh 2');
    t.act(a.id, { type: 'bet', spot: 'andar', amount: 100 });
    t.act(a.id, { type: 'ready' });
    expect(a.v.phase).toBe('bet');
    expect(b.v.closesAt).toBeGreaterThan(Date.now());
    vi.advanceTimersByTime(12_000);
    expect(b.v.phase).toBe('deal');
    finish(() => b.v);
    expect(b.me.chips).toBe(START);
    const round = b.v.round;
    vi.advanceTimersByTime(7_000);
    expect(b.v.round).toBe(round + 1);
    t.act(b.id, { type: 'ready' });
    t.disconnect(a.id, a.conn); // the one we were waiting for drops out
    expect(b.v.phase).toBe('deal');
    expect(t.rejoin(a.token, a.conn)?.id).toBe(a.id);
    t.close();
  });
  it('a friend joining after a solo round does not leave the table stuck', () => {
    const t = new AndarTable('AAAAAA');
    const a = sit(t, 'Ansh');
    t.act(a.id, { type: 'bet', spot: 'andar', amount: 100 });
    t.act(a.id, { type: 'ready' });
    finish(() => a.v);
    const b = sit(t, 'Rohan');
    expect(b.v.nextAt).not.toBeNull();
    vi.advanceTimersByTime(7_000);
    expect(b.v.phase).toBe('bet');
    t.close();
  });
  it('never sends anything about the cards still to come', () => {
    const t = new AndarTable('AAAAAA');
    const a = sit(t, 'Ansh');
    t.act(a.id, { type: 'bet', spot: 'andar', amount: 10 });
    t.act(a.id, { type: 'ready' });
    finish(() => a.v);
    for (const v of a.seen) {
      expect(Object.keys(v)).not.toContain('deck');
      if (v.phase !== 'done') expect([v.winner, v.count]).toEqual([null, null]);
    }
    t.close();
  });
});
