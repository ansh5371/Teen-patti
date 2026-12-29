import type { Action, Card, RoomView, Variant } from './protocol.js';
import { REACTIONS } from './protocol.js';
import { RuleError } from './game/hand.js';
import type { Room } from './room.js';
import { newDeck } from './game/cards.js';
import { compareHands } from './game/handRank.js';

/** How a computer player leans. 0 to 1 each. */
export interface Style { name: string; avatar: number; brave: number; blind: number }
export const BOTS: Style[] = [
  { name: 'Priya', avatar: 5, brave: 0.35, blind: 0.45 },
  { name: 'Kabir', avatar: 1, brave: 0.75, blind: 0.8 },
  { name: 'Meera', avatar: 3, brave: 0.2, blind: 0.3 },
  { name: 'Rohan', avatar: 6, brave: 0.55, blind: 0.65 },
  { name: 'Zoya', avatar: 4, brave: 0.45, blind: 0.5 },
];

const DECK = newDeck();
/** Share of random hands these cards beat, by sampling. A guess, so a cheap RNG will do. */
function strength(cards: Card[], variant: Variant): number {
  let better = 0;
  const N = 240;
  for (let i = 0; i < N; i++) {
    const hand = new Set<Card>();
    while (hand.size < 3) hand.add(DECK[Math.floor(Math.random() * 52)]);
    const d = compareHands(cards, [...hand], variant);
    better += d > 0 ? 1 : d === 0 ? 0.5 : 0;
  }
  return better / N;
}

/**
 * Picks a move from the bot's OWN view of the table, the same object a remote
 * player would be sent. So bots can't see anyone's cards, or their own while blind.
 */
export function decide(view: RoomView, s: Style): Action | null {
  const me = view.players.find((p) => p.id === view.youId)!;
  const l = view.legal;
  const turnId = view.turn!.turnId;
  const luck = Math.random();
  const p = me.cards ? strength(me.cards, view.settings.variant) : 0.5;

  if (view.sideShow) return { type: 'sideShowReply', accept: p > 0.6 || luck < 0.45, turnId };
  if (!l) return null;
  const cost = l.call ?? l.allIn ?? 0;
  const heavy = cost / Math.max(1, me.chips); // how much this bet would hurt

  if (l.see && (luck > s.blind || heavy > 0.12)) return { type: 'see' };
  if (l.allIn !== null) return p > 0.62 - s.brave * 0.2 ? { type: 'allIn', turnId } : { type: 'pack', turnId };

  if (me.status === 'blind') {
    if (l.show !== null && view.pot > view.settings.boot * 25 && luck < 0.2) return { type: 'show', turnId };
    return { type: 'bet', raise: l.raise !== null && Math.random() < s.brave * 0.3, turnId };
  }

  const rivals = view.players.filter((x) => x.hasCards && x.status !== 'packed').length - 1;
  // Needs a better hand against more people and bigger bets; brave bots need less.
  const bar = 0.3 + rivals * 0.05 + Math.min(0.3, heavy * 1.5) - s.brave * 0.15;
  const bluff = Math.random() < s.brave * 0.12;
  if (p < bar && !bluff) return { type: 'pack', turnId };
  if (l.show !== null && p < 0.93 && luck < 0.3 + heavy * 2) return { type: 'show', turnId };
  if (l.sideShow !== null && p > 0.4 && p < 0.88 && luck < 0.4) return { type: 'sideShow', turnId };
  const raise = l.raise !== null && (p > 0.88 ? Math.random() < 0.6 : p > 0.7 ? Math.random() < s.brave * 0.35 : bluff);
  return { type: 'bet', raise, turnId };
}

/** Portraits by group, so a computer player never turns up wearing somebody else's face. */
const FACES = [[0, 1, 2, 6], [3, 4, 5, 7]];
function face(r: Room, own: number): number {
  const taken = new Set([...r.members.values()].map((m) => m.avatar));
  if (!taken.has(own)) return own;
  return FACES.find((g) => g.includes(own))!.find((x) => !taken.has(x)) ?? own;
}

/** Puts a computer player in an empty seat and plays it for as long as it sits there. */
export function seatBot(r: Room): void {
  const taken = new Set([...r.members.values()].map((m) => m.name));
  const free = [...BOTS, { ...BOTS[3], name: 'Arjun', avatar: 0 }].filter((b) => !taken.has(b.name));
  const s = free[Math.floor(Math.random() * free.length)] ?? BOTS[0];
  let done = '';
  let id = '';
  const later = (ms: number, fn: () => void) => setTimeout(() => {
    if (!r.members.has(id)) return;
    try { fn(); } catch (e) { if (!(e instanceof RuleError)) throw e; }
  }, ms);

  const onState = (view: RoomView) => {
    id ||= view.youId;
    const mine = view.players.find((p) => p.id === id)!;
    if (view.phase === 'lobby') {
      if (!mine.ready) later(300 + Math.random() * 900, () => r.act(id, { type: 'ready', ready: true }));
      return;
    }
    if (view.phase === 'result') {
      const key = `end${view.handNo}`;
      if (done === key) return;
      done = key;
      if (mine.chips < view.settings.boot && view.settings.allowRebuy) later(2500, () => r.act(id, { type: 'rebuy' }));
      if (view.result?.winners.some((w) => w.id === id) && Math.random() < 0.4) {
        later(2400, () => r.react(id, REACTIONS[[0, 1, 5, 7][Math.floor(Math.random() * 4)]]));
      }
      return;
    }
    if (view.turn?.playerId !== id) return;
    const key = `${view.handNo}:${view.turn.turnId}:${mine.status}`;
    if (key === done) return;
    done = key;
    const dealing = view.turn.turnId === 1 ? 2200 : 0;
    later(dealing + 900 + Math.random() * 1500, () => {
      const move = decide(r.viewFor(id), s);
      if (move) r.act(id, move);
    });
  };
  r.join({ name: s.name, avatar: face(r, s.avatar), bot: true }, {
    send: (event, ...args) => { if (event === 'state') onState((args[0] as { view: RoomView }).view); },
  });
}
