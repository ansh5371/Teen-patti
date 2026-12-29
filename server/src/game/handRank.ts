import type { Card, Suit, Variant } from '../protocol.js';

/**
 * HAND RANKING — pure functions, no game state.
 *
 * A hand becomes a small array of numbers, most significant first:
 *   [category, tiebreak1, tiebreak2, tiebreak3]
 * Comparing two hands is then just comparing the arrays left to right.
 * Suits never break ties, so two hands can be exactly equal.
 */
export enum Category {
  HighCard = 1,
  Pair,
  Colour,
  Sequence,
  PureSequence,
  Trail,
}

export interface HandValue {
  category: Category;
  score: number[];
  name: string;
}

const PLURAL: Record<number, string> = {
  2: 'Twos', 3: 'Threes', 4: 'Fours', 5: 'Fives', 6: 'Sixes', 7: 'Sevens', 8: 'Eights',
  9: 'Nines', 10: 'Tens', 11: 'Jacks', 12: 'Queens', 13: 'Kings', 14: 'Aces',
};
const SHORT: Record<number, string> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const short = (r: number) => SHORT[r] ?? String(r);

/**
 * Strength of a run, or 0 if the ranks aren't one. `r` is sorted high → low.
 *
 * The ace plays high (A-K-Q) or low (A-2-3) but never wraps (K-A-2 is nothing).
 * By Teen Patti convention A-K-Q is the best run and A-2-3 is SECOND best, above
 * K-Q-J, so A-2-3 scores 13.5: between K-Q-J (13) and A-K-Q (14).
 * If your table plays A-2-3 as the lowest run, return 3 there instead.
 */
function runStrength(r: number[]): number {
  if (r[0] === 14 && r[1] === 3 && r[2] === 2) return 13.5;
  return r[0] - r[1] === 1 && r[1] - r[2] === 1 ? r[0] : 0;
}

/** AK47: these ranks stand in for any card. */
export const WILD = [14, 13, 4, 7];
const isWild = (c: Card) => WILD.includes(c.rank);

/** The best hand the wild cards can make. */
function evaluateWild(cards: Card[]): HandValue {
  const own = cards.filter((c) => !isWild(c));
  if (own.length === 3) return evaluate(cards);
  // Two or three wild cards always make a trail: of the card left over, or of aces.
  if (own.length < 2) {
    const rank = own[0]?.rank ?? 14;
    return evaluate([0, 1, 2].map(() => ({ rank, suit: 'S' }) as Card));
  }
  let best: HandValue | null = null;
  for (const suit of ['S', 'H', 'D', 'C'] as Suit[]) for (let rank = 2; rank <= 14; rank++) {
    const v = evaluate([...own, { rank, suit } as Card]);
    if (!best || compareScores(v.score, best.score) > 0) best = v;
  }
  return best!;
}

export function evaluate(cards: Card[], variant: Variant = 'classic'): HandValue {
  if (variant === 'ak47') return evaluateWild(cards);
  if (cards.length !== 3) throw new Error('A Teen Patti hand has exactly 3 cards');
  const r = cards.map((c) => c.rank as number).sort((a, b) => b - a);
  const sameSuit = cards.every((c) => c.suit === cards[0].suit);
  const run = runStrength(r);
  const runName = run === 13.5 ? 'A-2-3' : r.map(short).join('-');

  if (r[0] === r[2]) {
    return { category: Category.Trail, score: [Category.Trail, r[0]], name: `Trail of ${PLURAL[r[0]]}` };
  }
  if (run && sameSuit) {
    return { category: Category.PureSequence, score: [Category.PureSequence, run], name: `Pure Sequence ${runName}` };
  }
  if (run) {
    return { category: Category.Sequence, score: [Category.Sequence, run], name: `Sequence ${runName}` };
  }
  if (sameSuit) {
    return { category: Category.Colour, score: [Category.Colour, ...r], name: `Colour, ${short(r[0])} high` };
  }
  if (r[0] === r[1] || r[1] === r[2]) {
    // Sorted, so the middle card is always part of the pair.
    const pair = r[1];
    const kicker = r[0] === pair ? r[2] : r[0];
    return { category: Category.Pair, score: [Category.Pair, pair, kicker], name: `Pair of ${PLURAL[pair]}` };
  }
  return { category: Category.HighCard, score: [Category.HighCard, ...r], name: `${short(r[0])} high` };
}

/** > 0 if a wins, < 0 if b wins, 0 for an exact tie. */
export function compareHands(a: Card[], b: Card[], variant: Variant = 'classic'): number {
  const d = compareScores(evaluate(a, variant).score, evaluate(b, variant).score);
  return variant === 'muflis' ? -d : d; // Muflis turns the whole order upside down
}
export function compareScores(x: number[], y: number[]): number {
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** Everyone sharing the best hand (usually one entry, more on an exact tie). */
export function findWinners<T extends { cards: Card[] }>(entries: T[], variant: Variant = 'classic'): T[] {
  let best: T[] = [];
  for (const e of entries) {
    const d = best.length ? compareHands(e.cards, best[0].cards, variant) : 1;
    if (d > 0) best = [e];
    else if (d === 0) best.push(e);
  }
  return best;
}
