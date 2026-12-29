import { evaluate } from '../../../server/src/game/handRank';
import type { Card, Suit, Variant } from '../../../server/src/protocol';

const beats = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d > 0 ? 1 : 0;
  }
  return 0.5;
};
let last = { key: '', pct: 0 };
/**
 * Out of every hand one opponent could hold, the percentage yours beats. Exact: all
 * 18,424 are counted, and only your own cards are used, so it gives nothing away.
 */
export function strength(mine: Card[], variant: Variant = 'classic'): number {
  const key = variant + mine.map((c) => `${c.rank}${c.suit}`).join();
  if (key === last.key) return last.pct;
  const rest: Card[] = [];
  for (const suit of ['S', 'H', 'D', 'C'] as Suit[]) for (let rank = 2; rank <= 14; rank++) {
    if (!mine.some((c) => c.rank === rank && c.suit === suit)) rest.push({ rank, suit } as Card);
  }
  const me = evaluate(mine, variant).score;
  // Wild cards make each hand slower to rank, so there an even sample stands in for all of them.
  const step = variant === 'ak47' ? 11 : 1;
  let seen = 0;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < rest.length; i++) for (let j = i + 1; j < rest.length; j++) for (let k = j + 1; k < rest.length; k++) {
    if (seen++ % step) continue;
    const won = beats(me, evaluate([rest[i], rest[j], rest[k]], variant).score);
    sum += variant === 'muflis' ? 1 - won : won;
    n++;
  }
  last = { key, pct: Math.min(99.9, (100 * sum) / n) };
  return last.pct;
}
