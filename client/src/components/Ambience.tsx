import { motion } from 'framer-motion';
import { memo, useEffect, useState } from 'react';
import { sound } from '../lib/sound';
import { Mandala } from './ornaments';

/** Gold dust hanging in the lamplight. Plain CSS transforms, so it costs phones almost nothing. */
export const GoldDust = memo(function GoldDust({ n = 12 }: { n?: number }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {Array.from({ length: n }, (_, i) => {
        const r = (k: number) => ((Math.sin((i + 1) * 12.9898 * k) * 43758.5453) % 1 + 1) % 1; // same dust every time
        const size = 5 + r(1) * 7;
        return <i key={i} className="mote" style={{ left: `${r(2) * 100}%`, width: size, height: size, animationDuration: `${11 + r(3) * 14}s`, animationDelay: `${-r(4) * 25}s`, ['--sway' as string]: `${(r(5) - 0.5) * 120}px` }} />;
      })}
    </div>
  );
});

/** A scalloped Mughal arch with a brass lamp, standing behind whatever is in front of it. */
export const Arch = memo(function Arch({ className = '' }: { className?: string }) {
  const curve = 'M30 400V170C30 150 44 146 48 132 40 112 56 98 70 98 70 76 90 66 106 70 112 50 132 44 146 50 152 34 166 24 180 8 194 24 208 34 214 50 228 44 248 50 254 70 270 66 290 76 290 98 304 98 320 112 312 132 316 146 330 150 330 170V400';
  return (
    <svg viewBox="0 0 360 400" className={className} fill="none" aria-hidden>
      <defs>
        <linearGradient id="archline" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#f6de9c" /><stop offset=".5" stopColor="#dba63f" stopOpacity=".7" /><stop offset="1" stopColor="#dba63f" stopOpacity="0" /></linearGradient>
        <radialGradient id="archglow" cx=".5" cy=".3" r=".6"><stop stopColor="#e9b94f" stopOpacity=".34" /><stop offset="1" stopColor="#e9b94f" stopOpacity="0" /></radialGradient>
      </defs>
      <path d={curve} fill="url(#archglow)" stroke="url(#archline)" strokeWidth="2.400" />
      <path d={curve} transform="translate(180 200) scale(.945 .955) translate(-180 -190)" stroke="url(#archline)" strokeWidth=".9" />
      <path d={curve} transform="translate(180 200) scale(1.055 1.035) translate(-180 -204)" stroke="url(#archline)" strokeWidth=".9" opacity=".6" />
    </svg>
  );
});

/** Lacquered palace doors that swing open on the table. */
export function Doors() {
  const [gone, setGone] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (gone) return;
    sound.doors();
    const t = setTimeout(() => setGone(true), 1900);
    return () => clearTimeout(t);
  }, []);
  if (gone) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-[70] overflow-hidden" style={{ perspective: 1400 }} aria-hidden>
      <motion.div className="absolute inset-0" style={{ background: 'radial-gradient(60% 70% at 50% 50%, rgb(255 226 150 / .75), transparent)' }} initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 0] }} transition={{ duration: 1.5, delay: 0.3 }} />
      {[-1, 1].map((s) => (
        <motion.div key={s} className="door absolute inset-y-0 w-1/2 overflow-hidden" style={{ [s < 0 ? 'left' : 'right']: 0, transformOrigin: s < 0 ? 'left' : 'right' }}
          initial={{ rotateY: 0 }} animate={{ rotateY: s * -96, filter: ['brightness(1)', 'brightness(1.25)', 'brightness(.35)'] }} transition={{ duration: 1.35, delay: 0.35, ease: [0.6, 0, 0.2, 1] }}>
          <div className="door-panel absolute inset-3 sm:inset-6" />
          <svg viewBox="-100 -100 200 200" className="absolute top-1/2 h-[min(76vw,440px)] w-[min(76vw,440px)]" style={s < 0 ? { right: 0, transform: 'translate(50%,-50%)' } : { left: 0, transform: 'translate(-50%,-50%)' }} fill="none">
            <circle r="99" fill="#160d10" stroke="#dba63f" strokeWidth="2" /><g stroke="#f0cd7d" strokeWidth="1.300" transform="scale(.93)"><Mandala /></g>
          </svg>
          <span className="absolute inset-y-0 w-1.5" style={{ [s < 0 ? 'right' : 'left']: 0, background: 'linear-gradient(#fbe7ae,#8f5d18 30%,#f6de9c 50%,#8f5d18 70%,#fbe7ae)' }} />
        </motion.div>
      ))}
    </div>
  );
}

/** Slow golden rays, for behind a winner. */
export const Rays = ({ size }: { size: number }) => (
  <motion.div className="rays pointer-events-none absolute top-1/2 left-1/2 -z-10" style={{ width: size, height: size, marginLeft: -size / 2, marginTop: -size / 2 }}
    initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6 }} aria-hidden />
);
