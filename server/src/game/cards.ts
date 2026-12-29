import { randomInt } from 'node:crypto';
import type { Card, Rank, Suit } from '../protocol.js';

export const SUITS: Suit[] = ['S', 'H', 'D', 'C'];

export function newDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) for (let r = 2; r <= 14; r++) deck.push({ rank: r as Rank, suit });
  return deck;
}

/**
 * Fisher–Yates with a cryptographic RNG. Math.random() is predictable enough
 * that a determined player could reconstruct its state from past hands.
 */
export function shuffledDeck(): Card[] {
  const deck = newDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
