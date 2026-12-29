import type { Card, RoomView } from '../../../server/src/protocol';
import { useMemo, useState } from 'react';
import { SOLO } from '../lib/mode';
import { act, leaveRoom } from '../lib/net';
import { setCards, useStore } from '../lib/store';
import { fmt } from '../lib/hooks';
import { PlayingCard } from './PlayingCard';
import { Sheet } from './ui';

const c = (rank: number, suit: string) => ({ rank, suit }) as Card;
const HANDS: [string, string, Card[]][] = [
  ['Trail', 'Three of a kind', [c(14, 'S'), c(14, 'H'), c(14, 'D')]],
  ['Pure sequence', 'A run in one suit', [c(11, 'H'), c(12, 'H'), c(13, 'H')]],
  ['Sequence', 'A run in mixed suits', [c(8, 'S'), c(9, 'D'), c(10, 'C')]],
  ['Colour', 'One suit, no run', [c(3, 'D'), c(8, 'D'), c(13, 'D')]],
  ['Pair', 'Two of a kind', [c(12, 'S'), c(12, 'D'), c(5, 'C')]],
  ['High card', 'None of the above', [c(2, 'H'), c(9, 'C'), c(14, 'S')]],
];

export function RulesSheet({ open, onClose, view }: { open: boolean; onClose: () => void; view: RoomView }) {
  const s = view.settings;
  return (
    <Sheet open={open} onClose={onClose} title="Hand rankings">
      <ol>
        {HANDS.map(([name, what, cards]) => (
          <li key={name} className="flex items-center justify-between gap-3 border-t border-gold/20 py-2 first:border-0">
            <div className="leading-tight"><div className="text-lg font-semibold">{name}</div><div className="text-mist">{what}</div></div>
            <div className="flex gap-1">{cards.map((x, i) => <PlayingCard key={i} card={x} faceUp small width="36px" />)}</div>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-mist">Best run is A-K-Q, then A-2-3, then K-Q-J. Suits never break ties.</p>
      <h3 className="font-display mt-5 mb-1 text-xl text-gilt">Betting at this table</h3>
      <ul className="list-disc space-y-1.5 pl-5 leading-snug">
        <li>Blind: bet 1× or 2× the stake without looking.</li>
        <li>Seen: chaal is 2× the stake{s.seenRaise ? ', or raise to 4×' : ''}.</li>
        <li>Side show: with three or more in, a seen player can ask the seen player before them to compare privately. The weaker hand packs. On a tie, whoever asked packs.</li>
        <li>Show: with two left, pay one more bet to compare. A seen player can't ask a blind one. A tie splits the pot.</li>
        {s.maxBlindTurns > 0 && <li>After {s.maxBlindTurns} blind {s.maxBlindTurns === 1 ? 'bet' : 'bets'}, your cards open by themselves.</li>}
        <li>Biggest bet is {s.boot * s.maxBetX}. When the pot reaches {s.boot * s.potLimitX}, everyone shows.</li>
        <li>Can't cover the bet? Go all in, and everyone shows.</li>
      </ul>
    </Sheet>
  );
}

export function MenuSheet({ open, onClose, view }: { open: boolean; onClose: () => void; view: RoomView }) {
  const me = view.players.find((p) => p.id === view.youId)!;
  const cards = useStore((x) => x.cards);
  const [confirm, setConfirm] = useState<string | null>(null);
  const others = useMemo(() => view.players.filter((p) => p.id !== me.id), [view.players, me.id]);
  const inHand = view.phase === 'hand' && me.hasCards && me.status !== 'packed';
  const done = (fn: () => unknown) => () => { void fn(); setConfirm(null); onClose(); };
  /** Moves that would throw away a live hand need a second tap. */
  const risky = (key: string, fn: () => unknown) => (inHand && confirm !== key ? () => setConfirm(key) : done(fn));
  const text = (key: string, t: string) => (inHand && confirm === key ? 'This packs your hand. Tap again' : t);
  const b = 'btn w-full';
  return (
    <Sheet open={open} onClose={() => { setConfirm(null); onClose(); }} title="Table">
      <div className="flex flex-col gap-2.5">
        {me.seat !== null && (
          <>
            <button type="button" className={`${b} btn-quiet`} onClick={done(() => act({ type: 'sitOut', value: !me.sittingOut }))}>
              {me.sittingOut ? 'Deal me in again' : 'Sit out after this hand'}
            </button>
            {!SOLO && <button type="button" className={`${b} btn-quiet`} onClick={risky('watch', () => act({ type: 'standUp' }))}>{text('watch', 'Give up my seat and watch')}</button>}
          </>
        )}
        <button type="button" className={`${b} btn-quiet`} onClick={() => setCards(cards === 'black' ? 'ivory' : 'black')}>
          {cards === 'black' ? 'Switch to ivory card faces' : 'Switch to black card faces'}
        </button>
        {me.isHost && (
          <button type="button" className={`${b} btn-onyx`} disabled={view.phase === 'hand'} onClick={done(() => act({ type: 'toLobby' }))}>
            {view.phase === 'hand' ? 'Back to lobby (between hands)' : 'Back to lobby'}
          </button>
        )}
        <button type="button" className={`${b} btn-ruby`} onClick={risky('leave', leaveRoom)}>{text('leave', 'Leave table')}</button>
      </div>
      {!SOLO && (others.length > 0 || me.isHost) && (
        <>
          <h3 className="font-display mt-5 mb-1 text-xl text-gilt">At the table</h3>
          {(me.isHost ? [me, ...others] : others).map((p) => (
            <div key={p.id} className="flex min-h-12 items-center justify-between gap-3 border-t border-gold/20 py-1 first:border-0">
              <span className="truncate">{p.name}<span className="text-mist">{p.isHost ? ' (host)' : p.seat === null ? ' (watching)' : ''}</span></span>
              {me.isHost && <div className="flex flex-none gap-1.5">
                {p.seat !== null && !(view.phase === 'hand' && p.hasCards && p.status !== 'packed') && (
                  <button type="button" className="btn btn-quiet px-3 text-sm" onClick={() => act({ type: 'topUp', playerId: p.id })}>
                    +{fmt(view.settings.boot * view.settings.stackX)}<span className="sr-only"> chips for {p.name}</span>
                  </button>
                )}
                {p.id !== me.id && <button type="button" className="btn btn-quiet px-3 text-sm" onClick={() => (confirm === p.id ? done(() => act({ type: 'kick', playerId: p.id }))() : setConfirm(p.id))}>
                  {confirm === p.id ? 'Tap again' : 'Remove'}
                </button>}
              </div>}
            </div>
          ))}
        </>
      )}
    </Sheet>
  );
}
