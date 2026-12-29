import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import type { Pt } from '../lib/layout';
import { onGameEvents } from '../lib/net';
import { nextId } from '../lib/store';
import { RoundChip } from './Chips';

interface Flight { id: number; from: Pt; to: Pt; amount: number; delay: number; spin: number }

/** Chips in the air: from a player to the pot on a bet, back to the winner at the end. */
export function ChipFlights({ where, pot, award, size }: {
  where: (id: string) => Pt | null; pot: Pt; award: { id: string; amount: number }[] | null; size: number;
}) {
  const [fly, setFly] = useState<Flight[]>([]);
  const place = useRef({ where, pot });
  place.current = { where, pot };

  const launch = (from: Pt, to: Pt, amount: number, n: number) => {
    const batch = Array.from({ length: n }, (_, i): Flight => ({
      id: nextId(), from, amount, delay: i * 0.055, spin: 180 + Math.random() * 360,
      to: { x: to.x + (Math.random() - 0.5) * 44, y: to.y - 16 + (Math.random() - 0.5) * 20 },
    }));
    setFly((f) => [...f, ...batch]);
    setTimeout(() => setFly((f) => f.filter((x) => !batch.includes(x))), 900 + n * 60);
  };

  useEffect(() => onGameEvents((events) => {
    for (const e of events) {
      if (e.type !== 'bet') continue;
      const from = place.current.where(e.playerId);
      if (from) launch(from, place.current.pot, e.amount, e.kind === 'boot' ? 1 : e.raise ? 5 : 3);
    }
  }), []);
  useEffect(() => {
    for (const w of award ?? []) {
      const to = place.current.where(w.id);
      if (to) launch(place.current.pot, to, w.amount, 12);
    }
  }, [award]);

  return (
    <div className="pointer-events-none absolute inset-0 z-20" aria-hidden>
      <AnimatePresence>
        {fly.map((f) => (
          <motion.div key={f.id} className="absolute" style={{ left: -size / 2, top: -size / 2 }}
            initial={{ x: f.from.x, y: f.from.y, scale: 0.7, opacity: 0 }}
            animate={{
              x: f.to.x, y: [f.from.y, Math.min(f.from.y, f.to.y) - 46, f.to.y],
              scale: [0.7, 1.25, 0.9], opacity: [0, 1, 1], rotate: f.spin,
            }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.55, delay: f.delay, ease: 'easeInOut' }}>
            <RoundChip amount={f.amount} size={size} />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

const PETAL = ['#f0a53a', '#f7c948', '#c62a4b', '#e08a2e'];

/** Gold coins and flower petals on a canvas, bursting from the winner. */
export function Confetti({ at }: { at: Pt | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !at || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const dpr = Math.min(devicePixelRatio, 2);
    const w = (cv.width = cv.clientWidth * dpr);
    const h = (cv.height = cv.clientHeight * dpr);
    const g = cv.getContext('2d')!;
    const bits = Array.from({ length: 150 }, (_, i) => {
      const a = Math.random() * Math.PI * 2;
      const v = (3 + Math.random() * 11) * dpr;
      return {
        x: at.x * dpr, y: at.y * dpr, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 5 * dpr,
        r: (i % 5 < 2 ? 6 + Math.random() * 4 : 3.5 + Math.random() * 4) * dpr, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
        c: PETAL[i % PETAL.length], coin: i % 5 < 2, tilt: Math.random() * 6,
      };
    });
    const t0 = performance.now();
    let raf = 0;
    let last = t0;
    const draw = (now: number) => {
      const age = (now - t0) / 1000;
      const dt = Math.min(2.5, (now - last) / 16.7); // same speed on 60 and 120 Hz screens
      last = now;
      g.clearRect(0, 0, w, h);
      const glow = Math.max(0, 1 - age / 0.9);
      if (glow > 0) {
        const R = (60 + age * 340) * dpr;
        const rg = g.createRadialGradient(at.x * dpr, at.y * dpr, 0, at.x * dpr, at.y * dpr, R);
        rg.addColorStop(0, `rgba(255,226,140,${0.65 * glow})`);
        rg.addColorStop(1, 'rgba(255,200,90,0)');
        g.fillStyle = rg;
        g.fillRect(0, 0, w, h);
      }
      g.globalAlpha = Math.min(1, Math.max(0, 3.4 - age));
      for (const b of bits) {
        b.vx *= 0.975 ** dt; b.vy = b.vy * 0.975 ** dt + 0.17 * dpr * dt;
        b.x += b.vx * dt; b.y += b.vy * dt; b.rot += b.vr * dt; b.tilt += 0.12 * dt;
        g.save();
        g.translate(b.x, b.y); g.rotate(b.rot);
        const turn = Math.cos(b.tilt);
        if (b.coin) {
          // A rim behind the face gives the coin its thickness as it spins.
          g.fillStyle = '#8f5d18'; g.beginPath(); g.ellipse(0, b.r * 0.16, b.r, Math.max(0.5, b.r * Math.abs(turn)), 0, 0, 7); g.fill();
          g.fillStyle = turn > 0 ? '#f7d57c' : '#dba63f'; g.beginPath(); g.ellipse(0, 0, b.r, Math.max(0.5, b.r * Math.abs(turn)), 0, 0, 7); g.fill();
          g.strokeStyle = '#a8741f'; g.lineWidth = b.r * 0.12; g.beginPath(); g.ellipse(0, 0, b.r * 0.68, Math.max(0.3, b.r * 0.68 * Math.abs(turn)), 0, 0, 7); g.stroke();
        } else {
          g.scale(1, turn); g.fillStyle = b.c;
          g.beginPath(); g.moveTo(-b.r, 0); g.quadraticCurveTo(0, -b.r * 1.1, b.r, 0); g.quadraticCurveTo(0, b.r * 0.8, -b.r, 0); g.fill();
        }
        g.restore();
      }
      g.globalAlpha = 1;
      if (age < 3.4) raf = requestAnimationFrame(draw);
      else g.clearRect(0, 0, w, h);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); g.clearRect(0, 0, w, h); };
  }, [at]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 z-40 h-full w-full" aria-hidden />;
}
