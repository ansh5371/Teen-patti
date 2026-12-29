import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import type { Action, PlayerView, RoomView } from '../../../server/src/protocol';
import { fmt, useCountdown, useMedia } from '../lib/hooks';
import type { Pt } from '../lib/layout';
import { NO_CLOCK } from '../lib/mode';
import { act } from '../lib/net';
import { strength } from '../lib/odds';
import { useStore } from '../lib/store';
import { Avatar } from './Faces';
import { Divider } from './ornaments';
import { Count } from './Chips';
import { dealDelay, DealerChip, Reaction, StatusBadge, TurnAvatar } from './Seat';
import { PlayingCard } from './PlayingCard';

const HOLD_MS = 450;

/**
 * Your three cards. While blind, press and HOLD to look: a plain tap does
 * nothing, because looking doubles the price of every bet and can't be undone.
 * Once seen, a tap turns them face down again to hide them from your neighbour.
 */
function MyCards({ me, view, order, dealtCount, won, throwFrom, fresh }: {
  /** They were turned up a moment ago: two quickly, then the last one slowly */
  fresh: boolean;
  me: PlayerView; view: RoomView; order: number; dealtCount: number; won: boolean; throwFrom: Pt;
}) {
  const live = useStore((s) => s.dealtHand === view.handNo);
  const [hidden, setHidden] = useState(false);
  const [holding, setHolding] = useState(false);
  const timer = useRef(0);
  /** Letting go after a hold also fires a click, which must not hide the cards again */
  const justPeeked = useRef(false);
  const tilt = useRef<HTMLButtonElement>(null);
  const level = () => { tilt.current?.style.removeProperty('--rx'); tilt.current?.style.removeProperty('--ry'); };
  useEffect(() => setHidden(false), [view.handNo, view.phase]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const canSee = !!view.legal?.see;
  const stop = () => { clearTimeout(timer.current); setHolding(false); };
  const packed = me.status === 'packed';

  return (
    <button type="button" className={`tilt no-select relative mb-2 flex cursor-pointer touch-manipulation justify-center rounded-2xl ${packed ? 'brightness-50 saturate-50' : ''}`}
      ref={tilt} onPointerMove={(e) => {
        if (e.pointerType !== 'mouse') return;
        const b = e.currentTarget.getBoundingClientRect();
        tilt.current?.style.setProperty('--ry', `${((e.clientX - b.left) / b.width - 0.5) * 22}deg`);
        tilt.current?.style.setProperty('--rx', `${(0.5 - (e.clientY - b.top) / b.height) * 16}deg`);
      }}
      aria-label={canSee ? 'Your cards, face down. Hold to see them' : me.cards ? `Your cards: ${me.handName}. Tap to ${hidden ? 'show' : 'hide'}` : 'Your cards'}
      onPointerDown={() => {
        justPeeked.current = false;
        if (!canSee) return;
        setHolding(true);
        timer.current = window.setTimeout(() => { setHolding(false); justPeeked.current = true; void act({ type: 'see' }); }, HOLD_MS);
      }}
      onPointerUp={stop} onPointerLeave={() => { stop(); level(); }} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
      onClick={() => { if (!justPeeked.current && me.cards && view.phase === 'hand') setHidden((h) => !h); }}>
      {[0, 1, 2].map((i) => (
        <motion.div key={`${view.handNo}-${i}`} style={{ marginInline: 'calc(var(--card-w) * -0.11)', zIndex: i }}
          initial={live ? { ...throwFrom, rotate: 160, scale: 0.45, opacity: 0 } : false}
          animate={{ x: 0, y: holding ? -6 : Math.abs(i - 1) * 7, rotate: (i - 1) * 8, scale: 1, opacity: 1 }}
          transition={live && view.turn?.turnId === 1 && !holding && !me.cards
            ? { delay: dealDelay(order, i, dealtCount), type: 'spring', stiffness: 170, damping: 22, opacity: { delay: dealDelay(order, i, dealtCount), duration: 0.05 } }
            : { type: 'spring', stiffness: 300, damping: 24 }}>
          <PlayingCard card={me.cards?.[i] ?? null} wild={view.settings.variant === 'ak47'} faceUp={!hidden} width="var(--card-w)" won={won} delay={fresh ? [0.05, 0.3, 0.8][i] : i * 0.1} slow={fresh && i === 2} />
        </motion.div>
      ))}
      {holding && (
        <span className="absolute inset-x-3 bottom-1 z-10 h-1.5 overflow-hidden rounded-full bg-black/60">
          <motion.span className="block h-full bg-gilt" initial={{ width: 0 }} animate={{ width: '100%' }} transition={{ duration: HOLD_MS / 1000, ease: 'linear' }} />
        </span>
      )}
    </button>
  );
}

function ActionButton({ tone, label, amount, disabled, onClick, hotkey, className = '' }: {
  tone: 'gold' | 'onyx' | 'ruby' | 'quiet'; label: string; amount?: number | string | null; disabled?: boolean; onClick: () => void; hotkey?: string; className?: string;
}) {
  return (
    <button type="button" disabled={disabled} data-hotkey={hotkey}
      // Drop focus after a mouse click, or the space bar would press this again next turn.
      onClick={(e) => { if (e.detail) e.currentTarget.blur(); onClick(); }} className={`btn btn-${tone} relative min-w-0 flex-1 flex-col gap-0 px-1.5 short:min-h-12 sm:min-h-14 ${className}`}>
      <span className="text-[17px] whitespace-nowrap sm:text-lg">{label}</span>
      {hotkey && <kbd className="absolute top-1 right-1.5 hidden rounded border border-current/40 px-1 font-sans text-[11px] leading-4 opacity-60 lg:pointer-fine:block" aria-hidden>{hotkey}</kbd>}
      {amount !== undefined && amount !== null && (
        <span className="text-[14px] font-semibold whitespace-nowrap opacity-85">{typeof amount === 'number' ? fmt(amount) : amount}</span>
      )}
    </button>
  );
}

/** Every move, and only the moves the server says are legal right now. */
function Actions({ view, me, busy, go }: { view: RoomView; me: PlayerView; busy: boolean; go: (a: Action) => void }) {
  const l = view.legal;
  const turn = view.turn;
  const actor = view.players.find((p) => p.id === turn?.playerId);
  const nextIn = useCountdown(view.result?.nextHandAt);
  const row = 'flex w-full gap-2';

  if (me.seat === null) {
    const open = view.players.filter((p) => p.seat !== null).length < 6;
    return (
      <div className={`${row} items-center`}>
        <p className="flex-1 text-center text-lg text-mist">You're watching</p>
        {open && <ActionButton tone="gold" label="Take a seat" disabled={busy} onClick={() => go({ type: 'takeSeat' })} />}
      </div>
    );
  }
  const broke = me.chips < view.settings.boot && (view.phase === 'result' || me.status === 'waiting');
  if (broke) {
    return view.settings.allowRebuy
      ? <div className={row}><ActionButton tone="gold" label="Buy a fresh stack" amount={view.settings.boot * view.settings.stackX} disabled={busy} onClick={() => go({ type: 'rebuy' })} /></div>
      : <p className="text-center text-lg text-mist">You're out of chips. Rebuys are off at this table.</p>;
  }
  if (me.sittingOut) {
    return <div className={row}><ActionButton tone="gold" label="I'm back, deal me in" disabled={busy} onClick={() => go({ type: 'sitOut', value: false })} /></div>;
  }
  if (view.phase === 'result') {
    return <p className="text-center text-lg text-mist">{view.result?.nextHandAt ? `Next hand in ${nextIn}` : 'Waiting for another player'}</p>;
  }
  if (me.status === 'waiting') return <p className="text-center text-lg text-mist">You're in from the next hand</p>;
  if (!l) return <p className="text-center text-lg text-mist">You packed. Watching this hand.</p>;

  // Someone wants to compare cards with me.
  if (view.sideShow?.to === me.id) {
    const asker = view.players.find((p) => p.id === view.sideShow!.from)?.name;
    return (
      <div className="w-full">
        <p className="mb-1.5 text-center leading-tight"><b className="text-gilt">{asker}</b> asks for a side show. The weaker hand packs.</p>
        <div className={row}>
          <ActionButton tone="ruby" label="Decline" disabled={busy} onClick={() => go({ type: 'sideShowReply', accept: false, turnId: turn!.turnId })} />
          <ActionButton tone="gold" label="Compare cards" disabled={busy} onClick={() => go({ type: 'sideShowReply', accept: true, turnId: turn!.turnId })} />
        </div>
      </div>
    );
  }

  const see = l.see && <ActionButton key="see" tone="onyx" label="See cards" hotkey="S" disabled={busy} onClick={() => go({ type: 'see' })} />;
  if (!l.pack || !turn) {
    return (
      <div className={`${row} items-center`}>
        <div className="flex min-w-0 flex-1 items-center justify-center gap-3 text-lg text-mist">
          {actor && <motion.div key={actor.id} className="flex-none max-[340px]:hidden" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}><Avatar avatar={actor.avatar} size={44} /></motion.div>}
          <span className="leading-tight text-balance">{view.sideShow ? `Side show: waiting for ${actor?.name}` : `${actor?.name ?? 'Someone'} is thinking`}</span>
        </div>
        {see}
      </div>
    );
  }

  const { turnId } = turn;
  const seen = me.status === 'seen';
  return (
    <div className="flex w-full flex-col gap-2 short:flex-row md:flex-row">
      <div className="flex flex-1 gap-2">
        <ActionButton tone="ruby" label="Pack" hotkey="P" disabled={busy} onClick={() => go({ type: 'pack', turnId })} />
        {see}
        {(l.show !== null || l.showHint) && <ActionButton tone="onyx" label="Show" hotkey="W" amount={l.show ?? l.showHint} disabled={busy || l.show === null} onClick={() => go({ type: 'show', turnId })} />}
        {seen && l.show === null && !l.showHint && l.allIn === null && (
          <ActionButton tone="onyx" label="Side show" hotkey="V" amount={l.sideShow ?? l.sideShowHint} disabled={busy || l.sideShow === null} onClick={() => go({ type: 'sideShow', turnId })} />
        )}
      </div>
      <div className="flex flex-1 gap-2">
        {l.allIn !== null
          ? <ActionButton tone="gold" label="All in, everyone shows" amount={l.allIn} disabled={busy} onClick={() => go({ type: 'allIn', turnId })} />
          : (
            <>
              <ActionButton tone="gold" label={seen ? 'Chaal' : 'Blind'} hotkey="C" amount={l.call} disabled={busy} onClick={() => go({ type: 'bet', raise: false, turnId })} />
              {(!seen || view.settings.seenRaise) && (
                <ActionButton tone="gold" label={seen ? 'Raise' : 'Blind 2×'} hotkey="R" amount={l.raise ?? 'At the limit'} disabled={busy || l.raise === null} onClick={() => go({ type: 'bet', raise: true, turnId })} />
              )}
            </>
          )}
      </div>
    </div>
  );
}

/** How your hand does against any single hand someone else could hold. */
function Strength({ pct, late }: { pct: number; late: boolean }) {
  return (
    <div className="mt-1 w-[84px] max-w-full" title="Out of every hand another player could hold">
      <div className="h-1 overflow-hidden rounded-full bg-white/10"><motion.div className="h-full rounded-full bg-gradient-to-r from-[#8f5d18] to-gilt" initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.7, delay: late ? 2.1 : 0 }} /></div>
      <div className="mt-0.5 text-[13px] leading-tight whitespace-nowrap text-gilt">Beats {pct > 99 ? pct.toFixed(1) : Math.round(pct)}%</div>
    </div>
  );
}

export function Dock({ view, me, chips, order, dealtCount, won, throwFrom }: {
  /** Offset from this hand to the dealer */
  throwFrom: Pt;
  view: RoomView; me: PlayerView; chips: number; order: number; dealtCount: number; won: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const go = async (a: Action) => {
    if (busy) return;
    setBusy(true);
    await act(a);
    setBusy(false);
  };
  const reaction = useStore((s) => s.reactions.filter((r) => r.playerId === me.id).at(-1));
  const open = !!me.cards && view.phase === 'hand';
  const wasOpen = useRef(open);
  const openedAt = useRef(0);
  if (open && !wasOpen.current) openedAt.current = Date.now();
  wasOpen.current = open;
  const fresh = Date.now() - openedAt.current < 2400;
  const myTurn = view.turn?.playerId === me.id;
  const timed = myTurn && view.turn!.seconds < NO_CLOCK;
  const secs = useCountdown(timed ? view.turn!.endsAt : null);
  const short = useMedia('(max-height: 520px) and (orientation: landscape)');
  const shown = Math.min(secs, view.turn?.seconds ?? 0);
  const seatedMe = me.seat !== null;

  return (
    <section aria-label="Your hand and actions" className="relative z-30 flex-none short:flex short:items-end short:gap-3 short:px-3">
      <div className={`mx-auto grid w-full max-w-3xl flex-none grid-cols-[1fr_auto_1fr] items-end px-2 short:mx-0 short:w-auto short:grid-cols-[auto_auto_auto] short:gap-3 short:px-0 short:pb-1.5 ${me.hasCards ? '-mt-9 sm:-mt-16 short:-mt-5' : ''}`}>
        {seatedMe && (
          <div className="relative flex flex-col items-center gap-0.5 justify-self-start pb-1.5 pl-1 sm:flex-row sm:gap-3 sm:justify-self-end sm:pr-7 sm:pb-3 short:flex-row short:gap-2 short:p-0">
            <div className="rounded-full transition-shadow duration-500" style={{ boxShadow: won ? '0 0 46px 20px rgb(246 205 110 / .7)' : undefined }}>
              <div className="relative">
                <TurnAvatar p={me} view={view} size={short ? 42 : 58} />
                {view.dealerId === me.id && <DealerChip className="-top-1 -right-2" />}
              </div>
            </div>
            <div className="flex flex-col items-center leading-tight sm:items-start">
              <span className="hidden max-w-36 truncate font-semibold sm:block short:hidden">{me.name}</span>
              <span className="text-lg font-bold text-gilt sm:text-xl"><Count value={chips} /></span>
            </div>
            <div className="absolute top-6 left-8"><Reaction r={reaction} /></div>
          </div>
        )}
        <div className="col-start-2">{me.hasCards && <MyCards me={me} view={view} order={order} dealtCount={dealtCount} won={won} throwFrom={throwFrom} fresh={fresh} />}</div>
        {seatedMe && (
          <div className="flex min-w-0 flex-col items-center gap-1 justify-self-stretch pb-2.5 text-center sm:items-start sm:pb-4 sm:pl-7 sm:text-left short:hidden">
            {timed && (
              <span className={`font-display text-3xl leading-none tabular-nums sm:text-4xl ${shown <= 5 ? 'text-[#ff7b7b]' : 'text-gilt'}`} role="timer" aria-label={`${shown} seconds left`}>{shown}</span>
            )}
            {me.hasCards && <StatusBadge p={me} />}
            {me.cards ? (
              // Say nothing until the last card has turned.
              <motion.div key={`${view.handNo}${me.handName}`} className="max-w-full leading-tight" initial={fresh ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} transition={{ delay: fresh ? 1.9 : 0 }}>
                <div className="text-sm text-ivory sm:text-base">{me.handName}</div>
                {open && me.status === 'seen' && <Strength pct={strength(me.cards, view.settings.variant)} late={fresh} />}
              </motion.div>
            ) : <span className="text-sm leading-tight text-ivory sm:text-base">{view.legal?.see ? 'Hold to look' : ''}</span>}
          </div>
        )}
      </div>

      <AnimatePresence initial={false}>
        <motion.div animate={{ borderColor: myTurn ? 'rgb(246 222 156 / .85)' : 'rgb(219 166 63 / .3)' }}
          className={`relative flex items-center rounded-t-3xl border-t bg-gradient-to-b from-[#2f2027] to-ink px-3 pt-3 shadow-[0_-12px_30px_rgb(0_0_0/.45)] short:min-w-0 short:flex-1 short:rounded-2xl short:border short:p-2 md:mx-auto md:mb-3 md:min-h-20 md:max-w-3xl md:rounded-2xl md:border md:!pb-2.5 ${me.seat === null ? 'min-h-20' : 'min-h-[128px] short:min-h-0'}`}
          style={{ paddingBottom: short ? 8 : 'calc(10px + var(--safe-b))' }}>
          <Divider className="pointer-events-none absolute -top-2 left-1/2 w-44 -translate-x-1/2 short:hidden" />
          {timed && short && <span className={`font-display mr-2 w-8 flex-none text-center text-3xl ${shown <= 5 ? 'text-[#ff7b7b]' : 'text-gilt'}`}>{shown}</span>}
          <div className="w-full"><Actions view={view} me={me} busy={busy} go={go} /></div>
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
