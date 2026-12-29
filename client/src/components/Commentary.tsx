import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import type { GameEvent, RoomView } from '../../../server/src/protocol';
import { fmt } from '../lib/hooks';
import type { TableLayout } from '../lib/layout';
import { onGameEvents } from '../lib/net';
import { nextId, useStore } from '../lib/store';
import { Avatar } from './ornaments';
import { CardBack } from './PlayingCard';

// ───────────────────────── the commentator ─────────────────────────

interface Line { id: number; text: string; loud: boolean }
const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)];

/** Turns what just happened into something a friend at the table might say. */
function describe(e: GameEvent, view: RoomView): Omit<Line, 'id'> | null {
  const find = (id: string) => view.players.find((p) => p.id === id);
  if (e.type === 'deal') return { text: `New hand. Boot is ${fmt(view.settings.boot)}`, loud: false };
  if (e.type === 'sideshowReveal' || e.type === 'result') return null; // both have their own display
  const id = e.type === 'sideshow' ? e.from : e.playerId;
  const me = id === view.youId;
  const name = me ? 'You' : find(id)?.name;
  if (!name) return null;
  /** "Priya raises" / "You raise" */
  const v = (they: string, you: string) => `${name} ${me ? you : they}`;

  switch (e.type) {
    case 'seen':
      return { text: v('looks at the cards', 'look at your cards'), loud: false };
    case 'pack': {
      if (view.phase !== 'hand') return null;
      const left = view.players.filter((p) => p.hasCards && p.status !== 'packed');
      const gone = e.auto ? v('ran out of time and packs', 'ran out of time and pack') : v('packs', 'pack');
      if (left.length === 2) {
        const [a, b] = left.map((p) => (p.id === view.youId ? 'you' : p.name));
        return { text: `${gone}. Down to ${a} and ${b}!`, loud: true };
      }
      return { text: gone, loud: false };
    }
    case 'bet': {
      const n = fmt(e.amount);
      if (e.kind === 'boot' || e.kind === 'sideshow') return null;
      if (e.kind === 'allin') return { text: v(`is all in with ${n}!`, `are all in with ${n}!`), loud: true };
      if (e.kind === 'show') return { text: v('calls for a show!', 'call for a show!'), loud: true };
      const nearLimit = view.pot >= view.settings.boot * view.settings.potLimitX * 0.6;
      if (e.raise) {
        const line = e.kind === 'blind'
          ? pick([v(`raises blind to ${n}!`, `raise blind to ${n}!`), v(`doubles it without looking! ${n}`, `double it without looking! ${n}`)])
          : pick([v(`raises to ${n}!`, `raise to ${n}!`), v(`turns up the heat with ${n}!`, `turn up the heat with ${n}!`), v(`pushes it to ${n}!`, `push it to ${n}!`)]);
        return { text: nearLimit ? `${line} The pot limit is close` : line, loud: true };
      }
      return { text: e.kind === 'blind' ? v(`stays blind for ${n}`, `stay blind for ${n}`) : v(`plays chaal, ${n}`, `play chaal, ${n}`), loud: false };
    }
    case 'sideshow':
      return null; // told by the face-off below
  }
}

export function Commentary({ lay }: { lay: TableLayout }) {
  const [line, setLine] = useState<Line | null>(null);
  const queue = useRef<Line[]>([]);
  const timer = useRef(0);

  useEffect(() => {
    const next = () => {
      const l = queue.current.shift() ?? null;
      setLine(l);
      // Hurry along when more is waiting, so the commentary never trails the game.
      timer.current = l ? window.setTimeout(next, (l.loud ? 2300 : 1600) * (queue.current.length ? 0.5 : 1)) : 0;
    };
    const off = onGameEvents((events, view) => {
      if (events.some((e) => e.type === 'sideshow')) {
        // The face-off takes over and tells this part itself.
        clearTimeout(timer.current);
        timer.current = 0;
        queue.current = [];
        return setLine(null);
      }
      for (const e of events) {
        const l = describe(e, view);
        if (l) queue.current.push({ ...l, id: nextId() });
      }
      if (queue.current.length > 3) queue.current = queue.current.filter((l, i, a) => l.loud || i === a.length - 1).slice(-3);
      if (!timer.current && queue.current.length) next();
    });
    return () => { off(); clearTimeout(timer.current); timer.current = 0; };
  }, []);

  // Between the pot and your cards; on a phone lying sideways, up in the header.
  const y = lay.squat ? -28 : (lay.pot.y + (lay.compact ? 52 : 82) + lay.h - (lay.compact ? 40 : 68)) / 2;
  return (
    <div className="pointer-events-none absolute z-[14] flex justify-center" style={{ left: 0, right: 0, top: y }} role="status" aria-live="polite">
      <AnimatePresence mode="wait">
        {line && (
          <motion.div key={line.id} className="-translate-y-1/2"
            initial={{ opacity: 0, scale: line.loud ? 0.4 : 0.9, y: 14 }}
            animate={{ opacity: 1, scale: line.loud ? [0.4, 1.14, 1] : 1, y: 0 }}
            exit={{ opacity: 0, y: -12, transition: { duration: 0.14 } }}
            transition={{ duration: line.loud ? 0.42 : 0.2 }}>
            <div className={`rounded-xl text-center leading-tight text-balance ${lay.compact ? 'max-w-40' : 'max-w-md'} ${line.loud
              ? `bg-gradient-to-b from-[#fbe7ae] to-[#dba63f] font-bold text-[#35200a] shadow-[0_0_30px_6px_rgb(246_205_110/.5)] ${lay.compact ? 'px-3 py-1.5 text-[15px]' : 'px-6 py-2 text-2xl'}`
              : `bg-ink/80 text-ivory ring-1 ring-gold/40 ${lay.compact ? 'px-2.5 py-1 text-sm' : 'px-4 py-1 text-lg'}`}`}>
              {line.text}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ───────────────────────── the side show ─────────────────────────

/** A talwar, hilt at the origin and blade pointing up. */
function Talwar() {
  return (
    <g>
      <path d="M-4 0C-8 -26 -4 -56 16 -80 8 -54 6 -26 4 0Z" fill="#f4efe2" stroke="#8f5d18" strokeWidth="1" />
      <path d="M0 -2C-3 -26 0 -50 12 -70" fill="none" stroke="#b9ad93" strokeWidth="1.500" />
      <path d="M-13 0Q0 6 13 0L11 6Q0 11 -11 6Z" fill="#dba63f" stroke="#8f5d18" strokeWidth=".8" />
      <rect x="-3.500" y="8" width="7" height="17" rx="2" fill="#a81c3c" stroke="#dba63f" />
      <circle cy="28" r="6" fill="#dba63f" stroke="#8f5d18" strokeWidth=".8" />
    </g>
  );
}

interface Duel { from: string; to: string; stage: 'asked' | 'accepted' | 'declined'; loser: string | null }

/**
 * Side show face-off, seen by the whole table: the two players step up from their
 * seats, swords cross, and one of them drops out. It shows who lost, never why:
 * the cards themselves go only to the two of them.
 */
export function SideShowDuel({ view, lay, where }: {
  view: RoomView; lay: TableLayout; where: (id: string) => { x: number; y: number } | null;
}) {
  const [ended, setEnded] = useState<Duel | null>(null);
  const revealing = useStore((s) => !!s.sideReveal);
  useEffect(() => {
    let t = 0;
    const off = onGameEvents((events) => {
      const e = events.find((x) => x.type === 'sideshow');
      if (!e || e.type !== 'sideshow') return;
      clearTimeout(t);
      if (e.stage === 'asked') return setEnded(null);
      setEnded({ from: e.from, to: e.to, stage: e.stage, loser: e.loser });
      t = window.setTimeout(() => setEnded(null), e.stage === 'accepted' ? 2800 : 1700);
    });
    return () => { off(); clearTimeout(t); };
  }, []);

  // Read from the view while it's pending, so it also appears after a reconnect.
  const duel: Duel | null = view.sideShow ? { ...view.sideShow, stage: 'asked', loser: null } : revealing ? null : ended;
  const from = view.players.find((p) => p.id === duel?.from);
  const to = view.players.find((p) => p.id === duel?.to);
  const c = { x: lay.w / 2, y: lay.squat ? lay.h / 2 : lay.pot.y };
  const size = lay.compact ? 58 : 92;
  const gap = lay.compact ? 74 : 132;
  const who = (p: { id: string; name: string }) => (p.id === view.youId ? 'You' : p.name);

  let text = '';
  if (duel && from && to) {
    const lost = duel.loser === from.id ? from : to;
    const won = lost === from ? to : from;
    text = duel.stage === 'asked' ? `${who(from)} ${from.id === view.youId ? 'challenge' : 'challenges'} ${to.id === view.youId ? 'you' : to.name}`
      : duel.stage === 'declined' ? `${who(to)} ${to.id === view.youId ? 'say' : 'says'} no`
      : `${who(won)} ${won.id === view.youId ? 'win' : 'wins'}. ${who(lost)} ${lost.id === view.youId ? 'pack' : 'packs'}`;
  }

  return (
    <AnimatePresence>
      {duel && from && to && (
        <motion.div key={`${duel.from}${duel.to}`} className="pointer-events-none absolute inset-0 z-[25]" role="status" aria-label={`Side show. ${text}`}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0" style={{ background: `radial-gradient(circle at ${c.x}px ${c.y}px, rgb(12 8 10 / .92) ${gap * 1.1}px, rgb(12 8 10 / .45) ${gap * 2.6}px, transparent)` }} />

          <motion.div className="absolute" style={{ left: c.x, top: c.y }}
            animate={duel.stage === 'accepted' ? { x: [0, -5, 6, -4, 3, 0] } : {}} transition={{ duration: 0.4, delay: 0.25 }}>
            {/* Crossed swords: they hover while waiting, clash on a yes, drop on a no */}
            <svg width={size * 1.7} height={size * 1.7} viewBox="-60 -70 120 120" className="absolute -translate-x-1/2 -translate-y-1/2 overflow-visible" aria-hidden>
              {[-1, 1].map((s) => (
                <motion.g key={s} initial={{ rotate: s * -80, x: s * 40, opacity: 0 }}
                  animate={duel.stage === 'asked' ? { rotate: [s * -34, s * -40, s * -34], x: s * 24, y: 0, opacity: 1 }
                    : duel.stage === 'accepted' ? { rotate: [s * -70, s * -30, s * -38], x: s * 24, y: 0, opacity: 1 }
                    : { rotate: s * -110, x: s * 46, y: 40, opacity: 0 }}
                  transition={duel.stage === 'asked' ? { rotate: { duration: 1.6, repeat: Infinity, ease: 'easeInOut' }, default: { duration: 0.4 } } : { duration: 0.45 }}>
                  <g transform={`scale(${s} 1) translate(0 26)`}><Talwar /></g>
                </motion.g>
              ))}
              {duel.stage === 'accepted' && Array.from({ length: 10 }, (_, i) => (
                <motion.path key={i} d="M0 -8V-22" stroke="#f6de9c" strokeWidth="3" strokeLinecap="round"
                  initial={{ rotate: i * 36, opacity: 0, scale: 0.3 }} animate={{ rotate: i * 36, opacity: [0, 1, 0], scale: [0.3, 1.8, 2.6] }}
                  transition={{ duration: 0.6, delay: 0.2 }} style={{ transformOrigin: '0px 0px' }} />
              ))}
            </svg>

            {[from, to].map((p, i) => {
              const side = i ? 1 : -1;
              const home = where(p.id) ?? c;
              const lost = duel.loser === p.id;
              const won = duel.loser !== null && !lost;
              return (
                <motion.div key={p.id} className="absolute"
                  initial={{ x: home.x - c.x, y: home.y - c.y, scale: 0.7 }}
                  animate={{ x: side * gap, y: lost ? 26 : 0, scale: won ? 1.14 : lost ? 0.86 : 1, rotate: lost ? side * 9 : 0 }}
                  exit={{ x: home.x - c.x, y: home.y - c.y, scale: 0.6, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 170, damping: 19, delay: duel.stage === 'accepted' ? 0.5 : 0 }}>
                  <div className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center">
                    <div className="rounded-full transition-all duration-500" style={{
                      transitionDelay: duel.stage === 'accepted' ? '.5s' : '0s',
                      filter: lost ? 'grayscale(1) brightness(.6)' : 'none',
                      boxShadow: won ? '0 0 34px 12px rgb(246 205 110 / .75)' : '0 0 0 0 transparent',
                    }}><Avatar name={p.name} avatar={p.avatar} size={size} /></div>
                    <div className="-mt-3 flex">
                      {[0, 1, 2].map((k) => (
                        <div key={k} className="overflow-hidden rounded-[3px] shadow-md ring-1 ring-gold/70" style={{ width: size * 0.36, marginInline: -size * 0.05, rotate: `${(k - 1) * 11}deg`, translate: `0 ${Math.abs(k - 1) * 3}px` }}><CardBack /></div>
                      ))}
                    </div>
                    <div className={`mt-1 truncate font-semibold ${lay.compact ? 'max-w-24 text-sm' : 'max-w-40 text-lg'}`}>{who(p)}</div>
                  </div>
                </motion.div>
              );
            })}

            <div className="absolute w-max -translate-x-1/2 text-center" style={{ top: -size * 1.28 - (lay.compact ? 14 : 24) }}>
              <div className={`font-display leading-none text-gilt ${lay.compact ? 'text-2xl' : 'text-4xl'}`}>Side show</div>
            </div>
            <motion.div key={duel.stage} className={`absolute w-max -translate-x-1/2 text-center leading-tight font-semibold text-balance ${lay.compact ? 'max-w-72 text-base' : 'max-w-lg text-xl'}`} style={{ top: size * 1.12 }}
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: duel.stage === 'accepted' ? 0.6 : 0.1 }}>{text}</motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
