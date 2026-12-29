import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import type { RoomView } from '../../../server/src/protocol';
import type { TableLayout } from '../lib/layout';
import { describe, refillLine, sideShowClip, winLines, type Line } from '../lib/lines';
import { onGameEvents } from '../lib/net';
import { DEAL_GAP } from '../lib/sound';
import { nextId, useStore } from '../lib/store';
import { hush, say, spokenFor, warmUp } from '../lib/voice';

export type Mood = 'calm' | 'dealing' | 'cheer' | 'smirk';

/** Munim ji, keeper of the table: drawn head and shoulders in a 120 × 120 box. */
export function Portrait({ mood, talking }: { mood: Mood; talking: boolean }) {
  const skin = '#a9693f';
  const dark = '#1b1214';
  const brow = mood === 'smirk' ? [-3, -9] : mood === 'cheer' ? [-4, -4] : [0, 0];
  return (
    <svg viewBox="0 0 120 120" className="block h-full w-full" aria-hidden>
      <defs>
        <radialGradient id="munimBack" cx=".5" cy=".35" r=".75"><stop stopColor="#7c5a26" /><stop offset="1" stopColor="#1d1216" /></radialGradient>
        <linearGradient id="munimCoat" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#2c252b" /><stop offset="1" stopColor="#0b080a" /></linearGradient>
        <linearGradient id="munimTurban" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#c22b4a" /><stop offset="1" stopColor="#6a0f28" /></linearGradient>
        <clipPath id="munimClip"><circle cx="60" cy="60" r="56" /></clipPath>
      </defs>
      <circle cx="60" cy="60" r="59" fill="#dba63f" />
      <circle cx="60" cy="60" r="56" fill="url(#munimBack)" />
      <g clipPath="url(#munimClip)">
        <motion.g animate={{ rotate: mood === 'cheer' ? [0, -4, 4, 0] : 0, y: talking ? [0, -1.5, 0] : 0 }} style={{ transformOrigin: '60px 110px' }}
          transition={{ duration: talking ? 0.45 : 0.8, repeat: talking || mood === 'cheer' ? Infinity : 0 }}>
          {/* Broad shoulders in a black bandhgala */}
          <path d="M-4 124C0 98 22 91 44 87H76C98 91 120 98 124 124Z" fill="url(#munimCoat)" stroke="#dba63f" strokeWidth="1.200" />
          <path d="M45 74V90Q60 101 75 90V74Z" fill="#94572f" />
          <path d="M42 86Q60 101 78 86L80 95Q60 109 40 95Z" fill="#171114" stroke="#dba63f" strokeWidth="1.400" />
          <path d="M60 104V124" stroke="#dba63f" strokeWidth="1" /><circle cx="60" cy="109" r="2" fill="#f6de9c" /><circle cx="60" cy="117" r="2" fill="#f6de9c" />
          <path d="M84 107l12-3v7l-12 2Z" fill="#a81c3c" /><path d="M86 106l3-6 3 5 3-4" fill="none" stroke="#a81c3c" strokeWidth="2" />
          {/* Square jaw, ears, short beard */}
          <ellipse cx="36.500" cy="57" rx="4" ry="6.500" fill={skin} /><ellipse cx="83.500" cy="57" rx="4" ry="6.500" fill={skin} />
          <circle cx="36" cy="64" r="1.900" fill="#f6de9c" /><circle cx="84" cy="64" r="1.900" fill="#f6de9c" />
          <path d="M38 44H82V62C82 72 77 80 70 84Q60 88 50 84C43 80 38 72 38 62Z" fill={skin} />
          <path d="M38 56C40 66 42 69 46 69Q60 65 74 69C78 69 80 66 82 56V64C82 75 77 83 70 87Q60 91 50 87C43 83 38 75 38 64Z" fill={dark} />
          {/* Eyes: a slow blink, and brows that do most of the talking */}
          <motion.g animate={{ scaleY: [1, 1, 0.1, 1] }} transition={{ duration: 4.2, times: [0, 0.94, 0.97, 1], repeat: Infinity }} style={{ transformOrigin: '60px 55px' }}>
            <ellipse cx="50.500" cy="55" rx="4.200" ry="2.700" fill="#fdf6e6" /><ellipse cx="69.500" cy="55" rx="4.200" ry="2.700" fill="#fdf6e6" />
            <circle cx={mood === 'smirk' ? 52 : 50.500} cy="55" r="2.300" fill={dark} /><circle cx={mood === 'smirk' ? 71 : 69.500} cy="55" r="2.300" fill={dark} />
          </motion.g>
          <motion.path d="M43.500 50Q50 45.500 57 49.500L56.500 47Q50 42.500 43 47.500Z" fill={dark} animate={{ y: brow[0] / 2 }} />
          <motion.path d="M76.500 50Q70 45.500 63 49.500L63.500 47Q70 42.500 77 47.500Z" fill={dark} animate={{ y: brow[1] / 2, rotate: mood === 'smirk' ? 8 : 0 }} />
          <path d="M60 53L57 65Q60 67.500 63 65" fill="none" stroke="#7d4826" strokeWidth="1.500" strokeLinecap="round" />
          {/* The mouth sits under a serious moustache */}
          <motion.ellipse cx="60" cy="75" rx="6" fill="#4b0f16" animate={{ ry: talking ? [1.200, 4.500, 2, 5, 1.200] : mood === 'cheer' ? 3 : 1 }} transition={talking ? { duration: 0.5, repeat: Infinity } : { duration: 0.2 }} />
          <path d="M60 68Q52 64.500 45 69.500 39 73 35 67.500 36 77 45 76.500 54 76 60 71.500 66 76 75 76.500 84 77 85 67.500 81 73 75 69.500 68 64.500 60 68Z" fill={dark} stroke="#3a282b" strokeWidth=".6" />
          {/* Turban with a jewelled sarpech */}
          <path d="M34 47C28 20 44 9 62 9 82 9 92 24 86 47Q74 34 60 35 46 34 34 47Z" fill="url(#munimTurban)" />
          <path d="M35 42Q58 31 80 12M38 32Q58 24 72 10M33 47Q62 29 87 28M46 16Q56 14 64 9" fill="none" stroke="#f6de9c" strokeOpacity=".5" strokeWidth="1.300" />
          <path d="M60 14C56 4 62 -2 70 0 70 7 66 9 63 16Z" fill="#fbf4e2" stroke="#dba63f" />
          <path d="M60 14Q67 22 60 31 53 22 60 14Z" fill="#dba63f" stroke="#7a4d10" strokeWidth=".8" /><circle cx="60" cy="22.500" r="2.700" fill="#a81c3c" />
        </motion.g>
      </g>
      <circle cx="60" cy="60" r="57.500" fill="none" stroke="#f6de9c" strokeOpacity=".7" />
    </svg>
  );
}

export const TONE = {
  quiet: 'bg-ink/85 text-ivory ring-1 ring-gold/40',
  loud: 'bg-gradient-to-b from-[#fbe7ae] to-[#dba63f] font-bold text-[#35200a] shadow-[0_0_26px_4px_rgb(246_205_110/.4)]',
  cheer: 'bg-gradient-to-b from-[#fff3c9] to-[#e9b94f] font-bold text-[#35200a] shadow-[0_0_44px_12px_rgb(246_205_110/.65)]',
  roast: 'bg-gradient-to-b from-[#b52544] to-[#6a0f28] font-bold text-[#ffeae4] ring-1 ring-gilt/60 shadow-[0_0_30px_6px_rgb(168_28_60/.6)]',
};

/**
 * The dealer: throws the cards, calls the game, congratulates whoever wins and has
 * a word for anyone who goes broke. The lines are written in lib/lines.ts.
 */
export function Dealer({ lay }: { lay: TableLayout }) {
  const [line, setLine] = useState<(Line & { id: number }) | null>(null);
  const [dealing, setDealing] = useState(false);
  const queue = useRef<Line[]>([]);
  const timer = useRef(0);

  useEffect(() => {
    const timers = new Set<number>();
    const later = (ms: number, fn: () => void) => timers.add(window.setTimeout(fn, ms));
    warmUp();
    let busyUntil = 0;
    let topUps: Map<string, number> | null = null;

    const next = () => {
      const l = queue.current.shift();
      if (!l) { timer.current = 0; return setLine(null); }
      setLine({ ...l, id: nextId() });
      const speaking = l.clip ? spokenFor(l.clip, l.who) : 0;
      busyUntil = Date.now() + speaking;
      if (l.clip) void say(l.clip, l.who);
      const reading = Math.max(l.tone === 'quiet' ? 1600 : 1500 + l.text.length * 40, speaking + 300);
      // Hurry through small talk when more is waiting, but let the big lines land.
      const rush = queue.current.length && l.tone !== 'cheer' && l.tone !== 'roast' ? 0.6 : 1;
      timer.current = window.setTimeout(next, Math.max(reading * rush, speaking + 120)); // never talk over himself
    };
    const add = (...lines: Line[]) => {
      queue.current.push(...lines);
      if (queue.current.length > 3) queue.current = queue.current.filter((l) => l.tone !== 'quiet').slice(-2);
      if (!timer.current && queue.current.length) next();
    };
    const clear = () => { clearTimeout(timer.current); timer.current = 0; queue.current = []; setLine(null); };

    const deal = (view: RoomView) => {
      setDealing(true);
      later(500 + view.players.filter((p) => p.hasCards).length * 3 * DEAL_GAP * 1000, () => setDealing(false));
    };
    // The first deal is what brings up this screen, so its event has already passed.
    const { view: start, dealtHand } = useStore.getState();
    if (start?.phase === 'hand' && dealtHand === start.handNo && start.turn?.turnId === 1) {
      deal(start);
      add(describe({ type: 'deal', handNo: start.handNo }, start)!);
      topUps = new Map(start.board.map((r) => [r.id, r.topUps]));
    }

    const off = onGameEvents((events, view) => {
      const now = new Map(view.board.map((r) => [r.id, r.topUps]));
      if (topUps) for (const [id, n] of now) {
        const name = view.board.find((r) => r.id === id)!.name;
        if (n > (topUps.get(id) ?? n)) add(refillLine(name, n, view));
      }
      topUps = now;

      const duel = events.find((e) => e.type === 'sideshow');
      if (duel?.type === 'sideshow') {
        clear(); // the face-off shows this part, so he only speaks
        return void say(sideShowClip(duel.stage, view), duel.stage === 'asked' ? view.players.find((p) => p.id === duel.from)?.name : undefined);
      }
      if (events.some((e) => e.type === 'deal')) { clear(); deal(view); }
      for (const e of events) { const l = describe(e, view); if (l) add(l); }
      if (events.some((e) => e.type === 'result')) {
        // Wait for the cards to turn over and the pot to be paid before giving it away.
        const reveal = view.result?.reason === 'last-standing' ? 700 : 1750;
        later(Math.min(3600, Math.max(reveal, busyUntil - Date.now() + 200)), () => { queue.current = []; clearTimeout(timer.current); timer.current = 0; add(...winLines(view)); });
      }
    });
    return () => { off(); clearTimeout(timer.current); timer.current = 0; timers.forEach(clearTimeout); hush(); };
  }, []);

  const talking = !!line && line.tone !== 'quiet';
  const mood: Mood = dealing ? 'dealing' : line?.tone === 'cheer' ? 'cheer' : line?.tone === 'roast' ? 'smirk' : 'calm';
  const { x, y, size } = lay.dealer;
  const lineY = lay.squat ? -28 : (lay.pot.y + (lay.compact ? 52 : 82) + lay.h - (lay.compact ? 40 : 68)) / 2;
  const speech = line?.tone === 'cheer' || line?.tone === 'roast';

  return (
    <>
      <div className="pointer-events-none absolute z-[9]" style={{ left: x - size / 2, top: y - size / 2, width: size, height: size }}>
        <motion.div className="h-full w-full rounded-full" animate={{
          scale: talking ? 1.08 : 1,
          boxShadow: mood === 'smirk' ? '0 0 26px 6px rgb(190 40 70 / .7)' : talking ? '0 0 26px 6px rgb(246 205 110 / .6)' : '0 6px 16px 0 rgb(0 0 0 / .5)',
        }}><Portrait mood={mood} talking={talking} /></motion.div>
        {/* His hand flicking cards off the deck */}
        <AnimatePresence>
          {dealing && (
            <motion.svg viewBox="0 0 60 40" className="absolute" style={{ width: size * 0.62, left: size * 0.52, top: size * 0.62 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} aria-hidden>
              <g transform="rotate(-8 20 24)"><rect x="6" y="10" width="20" height="28" rx="2.500" fill="#0b080a" stroke="#dba63f" /><rect x="8" y="8" width="20" height="28" rx="2.500" fill="#1d1519" stroke="#f0cd7d" /><path d="M18 14l5 8-5 8-5-8Z" fill="none" stroke="#dba63f" /></g>
              <motion.g animate={{ x: [0, 14, 0], rotate: [0, 14, 0] }} transition={{ duration: DEAL_GAP * 2, repeat: Infinity }}>
                <path d="M58 40L40 34Q30 33 22 27 19 23 25 22L36 25 29 18Q28 14 33 15L46 24 58 28Z" fill="#a9693f" stroke="#7d4826" strokeWidth=".8" /><path d="M58 40L47 36.500 50 25.500 58 28Z" fill="#171114" stroke="#dba63f" strokeWidth="1" />
              </motion.g>
            </motion.svg>
          )}
        </AnimatePresence>
      </div>

      <div className="pointer-events-none absolute z-[14] flex justify-center" style={{ left: 0, right: 0, top: lineY }} role="status" aria-live="polite">
        <AnimatePresence mode="wait">
          {line && (
            <motion.div key={line.id} className="-translate-y-1/2"
              initial={{ opacity: 0, scale: talking ? 0.4 : 0.9, y: 14 }} animate={{ opacity: 1, scale: talking ? [0.4, 1.1, 1] : 1, y: 0 }}
              exit={{ opacity: 0, y: -12, transition: { duration: 0.14 } }} transition={{ duration: talking ? 0.42 : 0.2 }}>
              <div className={`rounded-xl text-center leading-tight text-balance ${TONE[line.tone]} ${lay.compact
                ? `${speech || lay.squat ? 'max-w-72' : 'max-w-44'} px-3 py-1.5 ${talking ? 'text-[15px]' : 'text-sm'}`
                : `max-w-lg ${talking ? 'px-6 py-2 text-xl' : 'px-4 py-1 text-lg'}`}`}>
                {line.text}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
