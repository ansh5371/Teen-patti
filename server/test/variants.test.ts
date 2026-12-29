import { describe, expect, it } from 'vitest';
import { Category, compareHands, evaluate, findWinners } from '../src/game/handRank.js';
import { TeenPattiHand } from '../src/game/hand.js';
import { Room } from '../src/room.js';
import { actionSchema } from '../src/validate.js';
import type { Card, RoomView } from '../src/protocol.js';

const R: Record<string, number> = { T: 10, J: 11, Q: 12, K: 13, A: 14 };
const h = (s: string) => s.split(' ').map((x) => ({ rank: R[x[0]] ?? Number(x[0]), suit: x[1] })) as Card[];

describe('Muflis', () => {
  it('turns the order upside down, and 5-3-2 off suit is unbeatable', () => {
    expect(compareHands(h('5S 3H 2D'), h('AS AH AD'), 'muflis')).toBeGreaterThan(0);
    expect(compareHands(h('5S 3H 2D'), h('6S 3H 2D'), 'muflis')).toBeGreaterThan(0);
    expect(compareHands(h('2S 2H 3D'), h('AS KH JD'), 'muflis')).toBeLessThan(0);
    expect(compareHands(h('9S 5H 2D'), h('9H 5S 2C'), 'muflis')).toBe(-0);
    expect(findWinners([{ cards: h('KS KH KD') }, { cards: h('9S 5H 2D') }], 'muflis')[0].cards[0].rank).toBe(9);
  });
  it('is really what decides a show', () => {
    // The deck is dealt from the end or the start depending on the engine, so check by outcome.
    for (let n = 0; n < 40; n++) {
      const t = new TeenPattiHand([{ id: 'a', name: 'A', chips: 1000 }, { id: 'b', name: 'B', chips: 1000 }], 0, { boot: 10, maxBet: 320, potLimit: 100_000, seenRaise: true, maxBlindTurns: 0, variant: 'muflis' });
      const who = t.active[0].id === 'a' ? ['a', 'b'] : ['b', 'a'];
      try { t.show(who[0]); } catch { t.show(who[1]); }
      const [a, b] = ['a', 'b'].map((id) => t.players.find((p) => p.id === id)!.cards);
      const d = compareHands(a, b);
      const won = t.result!.winners.map((w) => w.id);
      expect(won).toEqual(d === 0 ? expect.arrayContaining(['a', 'b']) : d > 0 ? ['b'] : ['a']);
    }
  });
});

describe('AK47', () => {
  const ev = (s: string) => evaluate(h(s), 'ak47');
  it('makes the best hand from wild cards', () => {
    expect(ev('AS KH 9D')).toMatchObject({ category: Category.Trail, name: 'Trail of Nines' });
    expect(ev('4S 7H KD').name).toBe('Trail of Aces');
    expect(ev('9S 9H 4D').name).toBe('Trail of Nines');
    expect(ev('QH JH 7S').name).toBe('Pure Sequence K-Q-J');
    expect(ev('QH JH 7S').category).toBe(Category.PureSequence);
    expect(ev('QH JD 7S').category).toBe(Category.Sequence);
    expect(ev('2H 9H 7S').category).toBe(Category.Colour);
    expect(ev('2H 9D 7S').name).toBe('Pair of Nines');
    expect(ev('2H 9D 5S').category).toBe(Category.HighCard);
  });
  it('never makes a hand worse than the plain rules would', () => {
    const suits = ['S', 'H', 'D', 'C'];
    for (let n = 0; n < 3000; n++) {
      const pick = new Set<number>();
      while (pick.size < 3) pick.add(Math.floor(Math.random() * 52));
      const cards = [...pick].map((i) => ({ rank: (i % 13) + 2, suit: suits[Math.floor(i / 13)] })) as Card[];
      const [a, b] = [evaluate(cards, 'ak47').score, evaluate(cards).score];
      const i = a.findIndex((x, k) => x !== (b[k] ?? 0));
      if (i >= 0) expect(a[i]).toBeGreaterThan(b[i] ?? 0);
    }
  });
});

describe('choosing a variation', () => {
  it('reaches every player, and older pages that never send one play classic', () => {
    let view: RoomView | null = null;
    const r = new Room('AAAAAA');
    const m = r.join({ name: 'Ansh', avatar: 0 }, { send: (e: string, p: any) => { if (e === 'state') view = p.view; } } as never);
    const { variant, ...old } = r.settings;
    expect(variant).toBe('classic');
    r.act(m.id, { type: 'settings', settings: { ...r.settings, variant: 'ak47' } });
    expect(view!.settings.variant).toBe('ak47');
    const parsed = actionSchema.parse({ type: 'settings', settings: old });
    expect(parsed.type === 'settings' && parsed.settings.variant).toBe('classic');
    expect(actionSchema.safeParse({ type: 'settings', settings: { ...old, variant: 'nonsense' } }).success).toBe(false);
    r.close();
  });
});
