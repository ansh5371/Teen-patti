import { describe, expect, it } from 'vitest';
import type { Card, Rank, Suit } from '../src/protocol.js';
import { newDeck, shuffledDeck } from '../src/game/cards.js';
import { Category, compareHands, evaluate, findWinners } from '../src/game/handRank.js';

const R: Record<string, number> = { T: 10, J: 11, Q: 12, K: 13, A: 14 };
/** h('AS KS QS') */
export const h = (s: string): Card[] =>
  s.split(' ').map((c) => ({ rank: (R[c[0]] ?? Number(c[0])) as Rank, suit: c[1] as Suit }));

describe('hand categories', () => {
  it.each([
    ['7S 7H 7D', Category.Trail, 'Trail of Sevens'],
    ['9S TS JS', Category.PureSequence, 'Pure Sequence J-10-9'],
    ['9S TH JS', Category.Sequence, 'Sequence J-10-9'],
    ['AS 2H 3D', Category.Sequence, 'Sequence A-2-3'],
    ['QS KH AD', Category.Sequence, 'Sequence A-K-Q'],
    ['AD 2D 3D', Category.PureSequence, 'Pure Sequence A-2-3'],
    ['KS AH 2D', Category.HighCard, 'A high'], // no wrap-around
    ['2S 9S KS', Category.Colour, 'Colour, K high'],
    ['4S 4H KD', Category.Pair, 'Pair of Fours'],
    ['4S KH KD', Category.Pair, 'Pair of Kings'],
    ['2S 7H JD', Category.HighCard, 'J high'],
  ])('%s', (cards, category, name) => {
    expect(evaluate(h(cards))).toMatchObject({ category, name });
  });

  it('matches the known frequency of every category across all 22,100 hands', () => {
    const deck = newDeck();
    const count: Record<number, number> = {};
    for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) for (let c = b + 1; c < 52; c++) {
      const k = evaluate([deck[a], deck[b], deck[c]]).category;
      count[k] = (count[k] ?? 0) + 1;
    }
    expect(count).toEqual({
      [Category.Trail]: 52, [Category.PureSequence]: 48, [Category.Sequence]: 720,
      [Category.Colour]: 1096, [Category.Pair]: 3744, [Category.HighCard]: 16440,
    });
  });
});

describe('comparing hands', () => {
  it('orders a full ladder from best to worst', () => {
    const ladder = [
      'AS AH AD', '2S 2H 2D', // trails
      'AS KS QS', 'AS 2S 3S', 'KS QS JS', '4S 3S 2S', // pure sequences, A-2-3 second
      'AS KH QS', 'AS 2H 3S', 'KS QH JS', '4S 3H 2S', // sequences
      'AS KS 9S', 'AS QS JS', '5S 3S 2S', // colours
      'AS AH 2D', 'KS KH AD', 'KS KH QD', '2S 2H 3D', // pairs
      'AS KH JD', 'AS KH TD', '5S 3H 2D', // high cards
    ].map(h);
    for (let i = 0; i < ladder.length; i++) for (let j = 0; j < ladder.length; j++) {
      expect(Math.sign(compareHands(ladder[i], ladder[j]))).toBe(Math.sign(j - i));
    }
  });
  it('ignores suits, so equal ranks tie', () => {
    expect(compareHands(h('AS KH 9D'), h('AC KD 9S'))).toBe(0);
  });
  it('finds one or several winners', () => {
    const a = { id: 'a', cards: h('AS KH 9D') };
    const b = { id: 'b', cards: h('AC KD 9S') };
    const c = { id: 'c', cards: h('2S 2H 3D') };
    expect(findWinners([a, b]).map((x) => x.id)).toEqual(['a', 'b']);
    expect(findWinners([a, b, c]).map((x) => x.id)).toEqual(['c']);
  });
});

it('shuffles a complete deck', () => {
  const key = (d: Card[]) => d.map((c) => `${c.rank}${c.suit}`);
  const d = key(shuffledDeck());
  expect(new Set(d).size).toBe(52);
  expect(d).not.toEqual(key(newDeck()));
});
