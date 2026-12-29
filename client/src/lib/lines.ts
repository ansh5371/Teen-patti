import type { GameEvent, RoomView } from '../../../server/src/protocol';
import { fmt } from './hooks';

/** What the dealer says. `say` is spoken aloud; quiet lines are only shown. */
export interface Line { text: string; tone: 'quiet' | 'loud' | 'cheer' | 'roast' }

/**
 * Picks a line by what happened, not at random, so everyone round the table
 * hears the same joke at the same time.
 */
function pick(list: string[], seed: string): string {
  let h = 7;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return list[h % list.length];
}

const DEAL = ['Fresh cards, fresh luck.', 'Cards are coming. Sit straight.', 'New hand. Show me some courage.', 'Hands off the table, I am dealing.', 'Let us see who is brave tonight.'];

/** For someone who has just lost their last chips. Teases the play, never the person. */
const ROAST = [
  '{n}, your chips have left you. They asked me not to say where.',
  '{n} is finished! Even my tea lasted longer than that stack.',
  'Zero balance, {n}. That was not a strategy, that was a donation.',
  '{n}, thank you for your generous contribution to everyone else.',
  'Lights out, {n}! Your wallet just filed a complaint.',
  '{n} played like a king and lost like a sponsor.',
  'Oh {n}. I have seen snow last longer in Rajasthan.',
  '{n}, the good news is, you cannot lose any more.',
];
const REFILL = [
  '{n} is back for more chips. Bold. Not wise, but bold.',
  'More chips for {n}! The table thanks you in advance.',
  '{n} buys again. Hope is a beautiful thing.',
  'Fresh stack for {n}. Try to keep this one till dinner.',
];
const REFILL_AGAIN = [
  '{n}, refill number {k}. Shall I open a monthly plan?',
  'Again, {n}? That is {k} times. I am naming a chair after you.',
  'Refill {k} for {n}. At this point you are an investor.',
];
const WIN_SHOW = [
  'Congratulations, {n}! {h}, and {a} is all yours.',
  'What a hand! {h}. Take your {a}, {n}.',
  '{n} wins it with {h}! Shabash!',
  'Well played, {n}. {h} beats them all.',
];
const WIN_FOLD = [
  'They all ran away! {a} to {n}. Shabash!',
  '{n} takes {a} without showing a card. That is style.',
  'Nobody dared. Congratulations, {n}!',
];
const WIN_STREAK = [
  '{k} in a row for {n}! Somebody stop this person.',
  '{n} again! That is {k} straight. Bow your heads.',
];
const fill = (s: string, o: Record<string, string | number>) => s.replace(/\{(\w)\}/g, (_, k: string) => String(o[k] ?? ''));

export function winLines(view: RoomView): Line[] {
  const r = view.result;
  if (!r) return [];
  const seed = `${view.code}${view.handNo}`;
  const out: Line[] = [];
  if (r.winners.length > 1) {
    out.push({ text: `A tie! ${r.winners.map((w) => w.name).join(' and ')} share the pot. How romantic.`, tone: 'cheer' });
  } else {
    const w = r.winners[0];
    const k = view.board.find((b) => b.id === w.id)?.streak ?? 0;
    const list = k >= 3 ? WIN_STREAK : r.handName ? WIN_SHOW : WIN_FOLD;
    out.push({ text: fill(pick(list, seed + w.name), { n: w.name, a: fmt(w.amount), h: r.handName ?? '', k }), tone: 'cheer' });
  }
  for (const p of view.players) {
    if (p.hasCards && p.chips < view.settings.boot) out.push({ text: fill(pick(ROAST, seed + p.name), { n: p.name }), tone: 'roast' });
  }
  return out;
}

export function refillLine(name: string, times: number, view: RoomView): Line {
  return { text: fill(pick(times > 1 ? REFILL_AGAIN : REFILL, `${view.handNo}${name}${times}`), { n: name, k: times }), tone: 'roast' };
}

/** Running commentary on a single event, or null if there's nothing to say. */
export function describe(e: GameEvent, view: RoomView): Line | null {
  const seed = `${view.handNo}:${view.turn?.turnId}:${view.pot}`;
  if (e.type === 'deal') return { text: `${pick(DEAL, seed)} Boot is ${fmt(view.settings.boot)}.`, tone: 'loud' };
  // The face-off, the reveal and the result are each told in their own way.
  if (e.type === 'sideshow' || e.type === 'sideshowReveal' || e.type === 'result') return null;
  const me = e.playerId === view.youId;
  const name = me ? 'You' : view.players.find((p) => p.id === e.playerId)?.name;
  if (!name) return null;
  /** "Priya raises" / "You raise" */
  const v = (they: string, you: string) => `${name} ${me ? you : they}`;

  if (e.type === 'seen') return { text: v('looks at the cards', 'look at your cards'), tone: 'quiet' };
  if (e.type === 'pack') {
    if (view.phase !== 'hand') return null;
    const left = view.players.filter((p) => p.hasCards && p.status !== 'packed');
    const gone = e.auto ? v('fell asleep and packs', 'ran out of time and pack') : v('packs', 'pack');
    if (left.length !== 2) return { text: gone, tone: 'quiet' };
    const [a, b] = left.map((p) => (p.id === view.youId ? 'you' : p.name));
    return { text: `${gone}. Down to ${a} and ${b}!`, tone: 'loud' };
  }
  const n = fmt(e.amount);
  if (e.kind === 'boot' || e.kind === 'sideshow') return null;
  if (e.kind === 'allin') return { text: v(`is all in with ${n}!`, `are all in with ${n}!`), tone: 'loud' };
  if (e.kind === 'show') return { text: v('calls for a show!', 'call for a show!'), tone: 'loud' };
  if (!e.raise) return { text: e.kind === 'blind' ? v(`stays blind for ${n}`, `stay blind for ${n}`) : v(`plays chaal, ${n}`, `play chaal, ${n}`), tone: 'quiet' };
  const line = pick(e.kind === 'blind'
    ? [v(`raises blind to ${n}!`, `raise blind to ${n}!`), v(`doubles it without looking! ${n}`, `double it without looking! ${n}`)]
    : [v(`raises to ${n}!`, `raise to ${n}!`), v(`turns up the heat with ${n}!`, `turn up the heat with ${n}!`), v(`pushes it to ${n}!`, `push it to ${n}!`)], seed);
  const nearLimit = view.pot >= view.settings.boot * view.settings.potLimitX * 0.6;
  return { text: nearLimit ? `${line} The pot limit is close` : line, tone: 'loud' };
}
