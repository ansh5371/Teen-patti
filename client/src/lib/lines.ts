import type { GameEvent, RoomView } from '../../../server/src/protocol';
import { fmt } from './hooks';
import script from './munim-lines.json';

/**
 * What the dealer says. The script is munim-lines.json: `t` is the caption and `v`
 * the words that were recorded. Captions carry the names and numbers; the recording
 * leaves them out, because those change. After editing `v`, run tools/make_voice.py.
 */
type Group = keyof typeof script;
export interface Line {
  text: string;
  tone: 'quiet' | 'loud' | 'cheer' | 'roast';
  /** Recorded clip, and whose name to call out before it */
  clip?: string;
  who?: string;
}

/** Chosen by what happened, not at random, so the whole table hears the same joke. */
function line(group: Group, seed: string, tone: Line['tone'], fill: Record<string, string | number>, who?: string): Line {
  let h = 7;
  for (const c of group + seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const list = script[group];
  const i = ((h ^ (h >>> 11)) >>> 0) % list.length; // ^ gives signed numbers, so back to unsigned
  const text = list[i].t.replace(/\{(\w)\}/g, (_, k: string) => String(fill[k] ?? ''));
  return { text, tone, clip: `${group}-${i}`, who };
}
/** Only the voice: the side show has its own display. */
export const sideShowClip = (stage: 'asked' | 'accepted' | 'declined', view: RoomView): string =>
  line(({ asked: 'sideAsk', accepted: 'sideYes', declined: 'sideNo' } as const)[stage], `${view.handNo}:${view.pot}`, 'loud', {}).clip!;

export function winLines(view: RoomView): Line[] {
  const r = view.result;
  if (!r) return [];
  const seed = `${view.code}${view.handNo}`;
  const rare = view.settings.variant === 'classic'; // wild cards make trails an everyday thing
  const w = r.winners[0];
  const k = view.board.find((b) => b.id === w.id)?.streak ?? 0;
  const out = [r.winners.length > 1
    ? line('tie', seed, 'cheer', { n: r.winners.map((x) => x.name).join(' and ') })
    : line(rare && r.handName?.startsWith('Trail') ? 'trail' : rare && r.handName?.startsWith('Pure') ? 'pure' : k >= 3 ? 'streak' : r.handName ? 'winShow' : 'winFold', seed, 'cheer', { n: w.name, a: fmt(w.amount), h: r.handName ?? '', k }, w.name)];
  for (const p of view.players) {
    if (p.hasCards && p.chips < view.settings.boot) out.push(line('roast', seed + p.name, 'roast', { n: p.name }, p.name));
  }
  return out;
}

/** Andar Bahar has one player, so there's nobody to keep in step with: any line will do. */
export const houseLine = (group: 'abOpen' | 'abClose' | 'abLong' | 'abWin' | 'abLose', fill: Record<string, string> = {}): Line =>
  line(group, String(Math.random()), group === 'abWin' ? 'cheer' : group === 'abLose' ? 'roast' : 'loud', fill);
export const houseRefill = (times: number, name: string): Line => line(times > 1 ? 'again' : 'refill', `${name}${times}${Math.random()}`, 'roast', { n: name || 'My friend', k: times }, name || undefined);

export const refillLine = (name: string, times: number, view: RoomView): Line =>
  line(times > 1 ? 'again' : 'refill', `${view.handNo}${name}${times}`, 'roast', { n: name, k: times }, name);

/** Running commentary on a single event, or null if there's nothing to say. */
export function describe(e: GameEvent, view: RoomView): Line | null {
  const seed = `${view.handNo}:${view.turn?.turnId}:${view.pot}`;
  if (e.type === 'deal') return line('deal', `${view.code}${view.handNo}`, 'loud', { b: fmt(view.settings.boot) });
  // The face-off, the reveal and the result are each told in their own way.
  if (e.type === 'sideshow' || e.type === 'sideshowReveal' || e.type === 'result') return null;
  const me = e.playerId === view.youId;
  const who = view.players.find((p) => p.id === e.playerId)?.name;
  if (!who) return null;
  /** "Priya raises" / "You raise" */
  const v = (they: string, you: string) => `${me ? 'You' : who} ${me ? you : they}`;

  if (e.type === 'seen') return { text: v('looks at the cards', 'look at your cards'), tone: 'quiet' };
  if (e.type === 'pack') {
    if (view.phase !== 'hand') return null;
    const left = view.players.filter((p) => p.hasCards && p.status !== 'packed');
    const gone = e.auto ? v('fell asleep and packs', 'ran out of time and pack') : v('packs', 'pack');
    if (left.length !== 2) return { text: gone, tone: 'quiet' };
    const [a, b] = left.map((p) => (p.id === view.youId ? 'you' : p.name));
    return line('two', seed, 'loud', { f: `${gone}. Down to ${a} and ${b}!` });
  }
  const n = fmt(e.amount);
  if (e.kind === 'boot' || e.kind === 'sideshow') return null;
  if (e.kind === 'allin') return line('allin', seed, 'loud', { f: v(`is all in with ${n}!`, `are all in with ${n}!`) }, who);
  if (e.kind === 'show') return line('show', seed, 'loud', { f: v('calls for a show!', 'call for a show!') }, who);
  const blind = e.kind === 'blind';
  if (!e.raise) return { text: blind ? v(`stays blind for ${n}`, `stay blind for ${n}`) : v(`plays chaal, ${n}`, `play chaal, ${n}`), tone: 'quiet' };
  const nearLimit = view.pot >= view.settings.boot * view.settings.potLimitX * 0.6;
  return line(nearLimit ? 'limit' : blind ? 'blind' : 'raise', seed, 'loud', { f: v(`${blind ? 'raises blind' : 'raises'} to ${n}!`, `${blind ? 'raise blind' : 'raise'} to ${n}!`) }, who);
}
