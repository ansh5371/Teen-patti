import type { Card, RoomView } from '../../../server/src/protocol';
import { useMemo, useState } from 'react';
import { PAGE, usePass, useSolo } from '../lib/mode';
import { previewSound, setSound, toggleMute } from '../lib/sound';
import { act, leaveRoom } from '../lib/net';
import { setCards, useStore, type SoundStyle } from '../lib/store';
import { fmt } from '../lib/hooks';
import { setMusic } from '../lib/music';
import { setDealerVoice } from '../lib/voice';
import { PlayingCard } from './PlayingCard';
import { variantOf } from '../lib/variants';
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

type Tab = 'play' | 'hands' | 'online';
const TABS: [Tab, string][] = [['play', 'How to play'], ['hands', 'Hands'], ['online', 'At this table']];

export function RulesSheet({ open, onClose, view }: { open: boolean; onClose: () => void; view: RoomView }) {
  const pass = usePass();
  const s = view.settings;
  const solo = useSolo();
  const [tab, setTab] = useState<Tab>('play');
  const list = 'list-disc space-y-2 pl-5 leading-snug';
  const h = 'font-display mt-4 mb-1 text-xl text-gilt first:mt-0';
  return (
    <Sheet open={open} onClose={onClose} title="Rules">
      <div className="mb-4 flex gap-1.5" role="tablist">
        {TABS.map(([k, name]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`btn flex-1 px-1 text-[15px] ${tab === k ? 'btn-gold' : 'btn-quiet'}`}>{name}</button>
        ))}
      </div>

      {tab !== 'online' && s.variant !== 'classic' && <p className="plate mb-4 rounded-xl px-4 py-3 leading-snug"><b className="text-gilt">{variantOf(s.variant).name}.</b> {variantOf(s.variant).what}{s.variant === 'muflis' ? ' Read the list of hands from the bottom up.' : ' Everything else is as usual.'}</p>}

      {tab === 'play' && (
        <div>
          <h3 className={h}>A hand in short</h3>
          <ol className="list-decimal space-y-2 pl-5 leading-snug">
            <li>Everyone pays the boot ({fmt(s.boot)}) and gets three cards, face down.</li>
            <li>Play goes clockwise, starting after the dealer. On your turn, bet or pack.</li>
            <li>The last player left takes the pot. If two are left, a show decides it.</li>
          </ol>
          <h3 className={h}>Blind or seen</h3>
          <ul className={list}>
            <li>Blind: you haven't looked. Bet 1× or 2× the stake.</li>
            <li>Seen: you've looked. Chaal costs 2× the stake{s.seenRaise ? ', a raise 4×' : ''}. You can't go back to blind.</li>
            {s.maxBlindTurns > 0 && <li>After {s.maxBlindTurns} blind {s.maxBlindTurns === 1 ? 'bet' : 'bets'}, your cards open by themselves.</li>}
          </ul>
          <h3 className={h}>Comparing cards</h3>
          <ul className={list}>
            <li>Side show, three or more in: a seen player pays a chaal and asks the seen player before them to compare in private. They can decline. If they accept, the weaker hand packs. On a tie, whoever asked packs.</li>
            <li>Show, two left: pay one more bet and both hands open. A seen player can't ask a blind one. A tie splits the pot.</li>
          </ul>
          <h3 className={h}>Limits</h3>
          <ul className={list}>
            <li>The biggest single bet is {fmt(s.boot * s.maxBetX)}, or half of that if you're blind.</li>
            <li>When the pot reaches {fmt(s.boot * s.potLimitX)}, everyone still in shows.</li>
            <li>Can't cover the bet? Go all in, and everyone shows.</li>
          </ul>
        </div>
      )}

      {tab === 'hands' && (
        <>
          <ol>
            {HANDS.map(([name, what, cards]) => (
              <li key={name} className="flex items-center justify-between gap-3 border-t border-gold/20 py-2 first:border-0">
                <div className="leading-tight"><div className="text-lg font-semibold">{name}</div><div className="text-mist">{what}</div></div>
                <div className="flex gap-1">{cards.map((x, i) => <PlayingCard key={i} card={x} faceUp small width="36px" />)}</div>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-mist">Best at the top. The best run is A-K-Q, then A-2-3, then K-Q-J. Suits never break ties.</p>
        </>
      )}

      {tab === 'online' && (
        <div>
          <h3 className={h}>Taking turns</h3>
          {pass ? <ul className={list}>
            <li>Pass the phone to whoever is named, then look away while they play.</li>
            <li>There's no clock.</li>
            <li>In a side show, the two of you look at the screen together.</li>
          </ul> : <ul className={list}>
            <li>You have {s.turnSeconds} seconds a turn. Run out and you pack.</li>
            <li>A side show request waits 15 seconds, then counts as declined.</li>
            <li>Miss two turns in a row and you sit out until you tap "I'm back".</li>
          </ul>}
          <h3 className={h}>Coming and going</h3>
          <ul className={list}>
            {!solo && <li>Up to six play. Join mid-hand and you're dealt in next hand. With six seated, you watch until a seat opens.</li>}
            {!solo && <li>Lose your connection and your seat, chips and cards are held for 5 minutes. The clock keeps running, so you may pack that hand.</li>}
            <li>Leave during a hand and you pack. Chips already in the pot stay there.</li>
            {!solo && <li>The host sets the limits before the first deal, and can remove players or top up their chips.</li>}
            {!solo && PAGE && <li>The game runs on the host's device. If the host closes the page, the table closes for everyone.</li>}
          </ul>
          <h3 className={h}>Chips</h3>
          <ul className={list}>
            <li>{s.allowRebuy ? `Out of chips? Take a fresh stack of ${fmt(s.boot * s.stackX)} between hands. The leaderboard counts it against you.` : 'Rebuys are off. Out of chips means you watch, unless the host tops you up.'}</li>
            <li>Chips are for fun only and have no value.</li>
          </ul>
          {!solo && <>
            <h3 className={h}>Fair play</h3>
            <ul className={list}>
              <li>Nobody is shown another player's cards before a show. A side show is seen only by the two in it.</li>
              {PAGE && <li>Cards travel encrypted to each player. The host's own browser does the dealing, so play with a host you trust.</li>}
            </ul>
          </>}
        </div>
      )}
    </Sheet>
  );
}

const STYLES: { id: SoundStyle; name: string; what: string }[] = [
  { id: 'casino', name: 'Card room', what: 'Real chips and cards, with a wooden knock on your turn' },
  { id: 'royal', name: 'Sitar and tabla', what: 'Real chips and cards, with plucked strings and drums' },
];
export function SoundSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { muted, soundStyle, volume, dealerVoice, music } = useStore();
  return (
    <Sheet open={open} onClose={onClose} title="Sound">
      <div className="flex flex-col gap-2.5" role="radiogroup" aria-label="Sound style">
        {STYLES.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={soundStyle === x.id && !muted}
            className={`btn w-full flex-col items-start gap-0.5 py-2.5 text-left ${soundStyle === x.id && !muted ? 'btn-gold' : 'btn-quiet'}`}
            onClick={() => { if (muted) toggleMute(); setSound({ soundStyle: x.id }); previewSound(); }}>
            {x.name}<span className="text-sm leading-tight font-normal opacity-85">{x.what}</span>
          </button>
        ))}
        <button type="button" className={`btn w-full ${muted ? 'btn-gold' : 'btn-quiet'}`} aria-pressed={muted} onClick={toggleMute}>{muted ? 'Sound is off. Turn on' : 'Turn sound off'}</button>
      </div>
      <button type="button" role="switch" aria-checked={dealerVoice && !muted} className={`btn mt-5 w-full ${dealerVoice && !muted ? 'btn-gold' : 'btn-quiet'}`}
          onClick={() => { if (muted) toggleMute(); setDealerVoice(muted || !dealerVoice); }}>
          {dealerVoice && !muted ? "Dealer's voice is on" : "Turn on the dealer's voice"}
      </button>
      <button type="button" role="switch" aria-checked={music && !muted} className={`btn mt-2.5 w-full ${music && !muted ? 'btn-gold' : 'btn-quiet'}`}
        onClick={() => { if (muted) toggleMute(); setMusic(muted || !music); }}>
        {music && !muted ? 'Palace music is on' : 'Turn on palace music'}
      </button>
      <label className="mt-5 block text-mist" htmlFor="volume">Volume</label>
      <input id="volume" type="range" min="0.1" max="1" step="0.05" value={volume} className="h-12 w-full accent-gold"
        onChange={(e) => setSound({ volume: Number(e.target.value) })} onPointerUp={previewSound} />
    </Sheet>
  );
}

export function MenuSheet({ open, onClose, view }: { open: boolean; onClose: () => void; view: RoomView }) {
  const me = view.players.find((p) => p.id === view.youId)!;
  const solo = useSolo();
  const pass = usePass();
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
        {me.seat !== null && !pass && (
          <>
            <button type="button" className={`${b} btn-quiet`} onClick={done(() => act({ type: 'sitOut', value: !me.sittingOut }))}>
              {me.sittingOut ? 'Deal me in again' : 'Sit out after this hand'}
            </button>
            {!solo && !(PAGE && me.isHost) && <button type="button" className={`${b} btn-quiet`} onClick={risky('watch', () => act({ type: 'standUp' }))}>{text('watch', 'Give up my seat and watch')}</button>}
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
        <button type="button" className={`${b} btn-ruby`} onClick={pass ? (confirm === 'leave' ? done(leaveRoom) : () => setConfirm('leave')) : risky('leave', leaveRoom)}>{pass ? (confirm === 'leave' ? 'Tap again to end the game' : 'End the game') : text('leave', PAGE && me.isHost && !solo ? 'Close the table for everyone' : 'Leave table')}</button>
      </div>
      {(!solo || pass) && (others.length > 0 || me.isHost) && (
        <>
          <h3 className="font-display mt-5 mb-1 text-xl text-gilt">At the table</h3>
          {me.isHost && !pass && view.players.filter((p) => p.seat !== null).length < 6 && (
            <button type="button" className={`${b} btn-quiet mb-1`} onClick={() => act({ type: 'addBot' })}>Add a computer player</button>
          )}
          {(me.isHost ? [me, ...others] : others).map((p) => (
            <div key={p.id} className="flex min-h-12 items-center justify-between gap-3 border-t border-gold/20 py-1 first:border-0">
              <span className="truncate">{p.name}<span className="text-mist">{p.bot ? ' (computer)' : p.isHost ? ' (host)' : p.seat === null ? ' (watching)' : ''}</span></span>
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
