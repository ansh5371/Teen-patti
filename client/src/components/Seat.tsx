import { AnimatePresence, motion } from 'framer-motion';
import type { PlayerView, RoomView } from '../../../server/src/protocol';
import type { Pt } from '../lib/layout';
import { NO_CLOCK } from '../lib/mode';
import { DEAL_GAP } from '../lib/sound';
import { useStore } from '../lib/store';
import { Count } from './Chips';
import { Avatar } from './Faces';
import { PlayingCard } from './PlayingCard';

/** Avatar with the countdown running round its rim. */
export function TurnAvatar({ p, view, size }: { p: PlayerView; view: RoomView; size: number }) {
  const offset = useStore((s) => s.clockOffset);
  const turn = view.turn?.playerId === p.id ? view.turn : null;
  // Start the drain partway through if we arrived late, or hold it during the deal.
  const delay = turn ? (turn.endsAt - Date.now() - offset) / 1000 - turn.seconds : 0;
  return (
    <div className={`relative rounded-full ${turn ? 'turn-glow' : ''}`} style={{ width: size, height: size }}>
      <div className={`transition-[filter,opacity] duration-300 ${p.status === 'packed' || !p.connected ? 'opacity-45 grayscale' : ''}`}>
        <Avatar name={p.name} avatar={p.avatar} size={size} />
      </div>
      {turn && turn.seconds < NO_CLOCK && (
        <svg key={`${view.handNo}:${turn.turnId}`} viewBox="0 0 100 100" className="absolute -inset-[7px] -rotate-90" aria-hidden>
          <circle cx="50" cy="50" r="46" fill="none" stroke="#000" strokeOpacity=".5" strokeWidth="7" />
          <circle cx="50" cy="50" r="46" fill="none" strokeWidth="6" strokeLinecap="round" pathLength="1" className="clock"
            style={{ animationDuration: `${turn.seconds}s`, animationDelay: `${delay}s` }} />
        </svg>
      )}
    </div>
  );
}

export function DealerChip({ className }: { className: string }) {
  return <span title="Dealer" className={`absolute grid h-5 w-5 place-items-center rounded-full bg-ivory text-xs font-bold text-ruby ring-2 ring-gold ${className}`}>D</span>;
}

const BADGE = {
  blind: 'bg-[#123f6b] text-[#cfe6ff] ring-[#6ea8de]/60',
  seen: 'bg-[#4a3410] text-gilt ring-gold/80',
  packed: 'bg-[#2a2a2e] text-[#b8b8bd] ring-white/20',
  waiting: 'bg-[#2a2a2e] text-[#b8b8bd] ring-white/20',
};
export function StatusBadge({ p }: { p: PlayerView }) {
  const text = !p.connected ? 'Offline'
    : p.status === 'waiting' ? (p.sittingOut ? 'Away' : 'Next hand')
    : { blind: 'Blind', seen: 'Seen', packed: 'Packed' }[p.status];
  return <span className={`rounded-full px-2 text-[13px] leading-5 font-semibold whitespace-nowrap ring-1 ${BADGE[p.status]}`}>{text}</span>;
}

/** When card `i` of the person `order` places after the dealer leaves the deck. */
export const dealDelay = (order: number, i: number, n: number) => 0.45 + (i * n + order) * DEAL_GAP;

export function Seat({ p, view, at, from, order, dealtCount, compact, chips, won, isDealer, centre }: {
  p: PlayerView; view: RoomView; at: Pt; from: Pt; order: number; dealtCount: number;
  compact: boolean; chips: number; won: boolean; isDealer: boolean; centre: number;
}) {
  const live = useStore((s) => s.dealtHand === view.handNo);
  const reaction = useStore((s) => s.reactions.filter((r) => r.playerId === p.id).at(-1));
  const size = compact ? 56 : 78;
  const revealed = !!p.cards;
  // Cards sit on the table side of the player, so they never leave the screen.
  const side = Math.abs(at.x - centre) < 30 ? 1 : at.x < centre ? 1 : -1;
  const cw = revealed ? (compact ? 36 : 58) : compact ? 25 : 36;
  const step = revealed ? cw * 0.68 : cw * 0.5;
  const cardX = side * (size / 2 + (revealed ? cw * 0.42 : cw * 0.3));

  return (
    <motion.div className="absolute" style={{ zIndex: revealed ? 12 : 10 }} initial={{ left: at.x, top: at.y, opacity: 0, scale: 0.6 }}
      animate={{ left: at.x, top: at.y, opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} transition={{ type: 'spring', stiffness: 220, damping: 26 }}>
      <div className="absolute" style={{ left: -size / 2, top: -size / 2 }}>
        <motion.div className="rounded-full" animate={{ boxShadow: won ? '0 0 50px 22px rgb(246 205 110 / .75)' : '0 0 0 0 rgb(246 205 110 / 0)' }}>
          <TurnAvatar p={p} view={view} size={size} />
        </motion.div>
        {isDealer && (
          <DealerChip className={`top-0 ${side > 0 ? '-left-2' : '-right-2'}`} />
        )}
      </div>

      {p.hasCards && (
        <div className="absolute" style={{ left: cardX, top: revealed ? -cw * 0.75 : -cw * 0.5 }}>
          <AnimatePresence>
            {p.status !== 'packed' && [0, 1, 2].map((i) => (
              <motion.div key={`${view.handNo}-${i}`} className="absolute" style={{ zIndex: i }}
                initial={live ? { x: from.x - at.x - cardX, y: from.y - at.y, rotate: 200, opacity: 0, scale: 1.2 } : false}
                animate={{
                  x: side > 0 ? i * step - cw * 0.3 : i * step - 2 * step - cw * 0.7,
                  y: revealed ? 0 : Math.abs(i - 1) * 2,
                  rotate: (i - 1) * (revealed ? 5 : 12), opacity: 1, scale: 1,
                }}
                exit={{ x: from.x - at.x - cardX, y: from.y - at.y, opacity: 0, rotate: 120, transition: { duration: 0.4 } }}
                transition={live && !revealed && view.turn?.turnId === 1 && view.phase === 'hand'
                  ? { delay: dealDelay(order, i, dealtCount), type: 'spring', stiffness: 190, damping: 23, opacity: { delay: dealDelay(order, i, dealtCount), duration: 0.05 } }
                  : { type: 'spring', stiffness: 240, damping: 24 }}>
                <PlayingCard card={p.cards?.[i] ?? null} wild={view.settings.variant === 'ak47'} faceUp={revealed} width={`${cw}px`} small won={won} delay={revealed ? i * 0.35 : 0} />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}

      <div className="absolute flex -translate-x-1/2 flex-col items-center" style={{ top: size / 2 - 9, width: compact ? 92 : 132 }}>
        <StatusBadge p={p} />
        <div className={`plate mt-0.5 w-full rounded-lg px-2 py-1 text-center leading-tight ${view.turn?.playerId === p.id ? 'plate-turn' : ''}`}>
          <div className={`truncate font-semibold ${compact ? 'text-sm' : 'text-base'}`}>{p.name}</div>
          <div className={`font-bold text-gilt ${compact ? 'text-sm' : 'text-base'}`}><Count value={chips} /></div>
        </div>
        <AnimatePresence mode="popLayout">
          {(revealed ? p.handName : p.lastAction) && p.status !== 'waiting' && (
            <motion.div key={revealed ? 'hand' : p.lastAction} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ delay: revealed ? 1.25 : 0 }}
              className={`mt-0.5 rounded-md px-1.5 text-center leading-tight whitespace-nowrap ${compact ? 'text-[13px]' : 'text-[15px]'} ${revealed ? 'bg-gilt font-bold text-[#35200a]' : 'text-ivory/90'}`}>
              {revealed ? p.handName : p.lastAction}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <Reaction r={reaction} />
    </motion.div>
  );
}

export function Reaction({ r }: { r?: { id: number; emoji: string } }) {
  return (
    <AnimatePresence>
      {r && (
        <motion.div key={r.id} className="pointer-events-none absolute z-30 text-5xl" style={{ left: -24, top: -44 }}
          initial={{ scale: 0, y: 24 }} animate={{ scale: [0, 1.25, 1], y: -6 }} exit={{ opacity: 0, y: -44 }}>{r.emoji}</motion.div>
      )}
    </AnimatePresence>
  );
}
