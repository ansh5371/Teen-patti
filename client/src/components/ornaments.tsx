import { memo } from 'react';

/** Paisley (buta), drawn in a 40 × 56 box. */
export const PAISLEY =
  'M19 54C5 54 0 42 4 31 8 20 20 18 24 9 26 4 24 1 29 1 37 2 38 12 37 21 36 28 40 34 37 43 34 50 28 54 19 54Z';
const PAISLEY_IN =
  'M19 48C10 48 6 41 9 33 12 25 23 23 28 13 30 10 32 12 31 18 30 27 34 33 31 40 29 45 25 48 19 48Z';

export function Paisley() {
  return (
    <g>
      <path d={PAISLEY} />
      <path d={PAISLEY_IN} opacity=".7" />
      <circle cx="19" cy="38" r="4.5" />
      <path d="M19 33q3-5 7-8" />
    </g>
  );
}

const petal = (r1: number, r2: number, w: number) =>
  `M0 ${-r1}C${w} ${-(r1 + (r2 - r1) * 0.35)} ${w * 0.7} ${-(r1 + (r2 - r1) * 0.75)} 0 ${-r2}C${-w * 0.7} ${-(r1 + (r2 - r1) * 0.75)} ${-w} ${-(r1 + (r2 - r1) * 0.35)} 0 ${-r1}Z`;

/** Lotus mandala, radius 100, centred on the origin. */
export const Mandala = memo(function Mandala() {
  const ring = (n: number, r1: number, r2: number, w: number, off = 0) =>
    Array.from({ length: n }, (_, i) => (
      <path key={`${r1}${i}`} d={petal(r1, r2, w)} transform={`rotate(${((i + off) * 360) / n})`} />
    ));
  return (
    <g>
      <circle r="12" />
      {ring(8, 12, 34, 9)}
      {ring(16, 34, 60, 8, 0.5)}
      <circle r="62" />
      <circle r="66" strokeDasharray="1 5" strokeWidth="3" strokeLinecap="round" />
      {ring(16, 70, 98, 13)}
      {ring(16, 74, 88, 6)}
      {Array.from({ length: 16 }, (_, i) => (
        <circle key={i} r="2" cy="-94" transform={`rotate(${(i + 0.5) * 22.5})`} />
      ))}
    </g>
  );
});

/** A thin gilt rule with a lotus in the middle. */
export function Divider({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 16" className={className} fill="none" stroke="var(--color-gold)" aria-hidden>
      <path d="M0 8h96M144 8h96" opacity=".6" />
      <path d="M120 1q5 5 0 14-5-9 0-14ZM120 15q-13 0-16-9 11 0 16 9 5-9 16-9-3 9-16 9ZM101 8a2 2 0 1 0-4 0 2 2 0 0 0 4 0ZM143 8a2 2 0 1 0-4 0 2 2 0 0 0 4 0Z" fill="var(--color-gold)" fillOpacity=".35" />
    </svg>
  );
}

/**
 * The table, drawn at its real pixel size so the ornament never stretches:
 * a gilt rim, a black lacquer rail, then wine velvet with a lotus border that
 * follows the edge, four corner butas and a mandala under the pot.
 */
export const TableFelt = memo(function TableFelt({ w, h, compact }: { w: number; h: number; compact: boolean }) {
  const rail = compact ? 13 : 20;
  const r = (inset: number) => Math.min(w, h) / 2 - inset;
  const oval = (inset: number) => ({ x: inset, y: inset, width: w - inset * 2, height: h - inset * 2, rx: r(inset) });

  // Walk the inner edge, dropping a small lotus every few pixels.
  const edge = rail + (compact ? 13 : 19);
  const R = r(edge);
  const sx = w - 2 * edge - 2 * R;
  const sy = h - 2 * edge - 2 * R;
  const arc = (Math.PI * R) / 2;
  const total = 2 * (sx + sy) + 4 * arc;
  const count = Math.max(12, Math.round(total / (compact ? 24 : 32)));
  const at = (d: number): [number, number, number] => {
    const sides: [number, number, number, number, number][] = [
      // length, corner centre x, y, start angle, straight run after the corner
      [sx, edge + R, edge + R, 0, 0], [sy, w - edge - R, edge + R, 90, 0],
      [sx, w - edge - R, h - edge - R, 180, 0], [sy, edge + R, h - edge - R, 270, 0],
    ];
    for (const [len, cx, cy, a] of sides) {
      const rad = ((a - 90) * Math.PI) / 180;
      const dir = (a * Math.PI) / 180;
      if (d < len) return [cx + Math.cos(rad) * R + Math.cos(dir) * d, cy + Math.sin(rad) * R + Math.sin(dir) * d, a];
      d -= len;
      if (d < arc) {
        const t = a + (d / arc) * 90;
        const q = ((t - 90) * Math.PI) / 180;
        const [nx, ny] = a === 0 || a === 180 ? [cx + Math.cos(dir) * len, cy] : [cx, cy + Math.sin(dir) * len];
        return [nx + Math.cos(q) * R, ny + Math.sin(q) * R, t];
      }
      d -= arc;
    }
    return [edge + R, edge, 0];
  };

  const m = Math.min(w, h);
  const b = (m / 100) * (compact ? 0.32 : 0.36);
  const k = r(0) * 0.4;
  const corners: [number, number, number, number][] = [
    [r(0) - k, r(0) - k, 1, 1], [w - r(0) + k, r(0) - k, -1, 1],
    [r(0) - k, h - r(0) + k, 1, -1], [w - r(0) + k, h - r(0) + k, -1, -1],
  ];
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 overflow-visible" aria-hidden>
      <defs>
        <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fbe7ae" /><stop offset=".25" stopColor="#c48a2c" />
          <stop offset=".5" stopColor="#f6de9c" /><stop offset=".75" stopColor="#8f5d18" /><stop offset="1" stopColor="#e9bd62" />
        </linearGradient>
        <linearGradient id="rail" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a3035" /><stop offset=".5" stopColor="#171114" /><stop offset="1" stopColor="#060405" />
        </linearGradient>
        <radialGradient id="felt" cx=".5" cy=".42" r=".72">
          <stop offset="0" stopColor="#a3294a" /><stop offset=".45" stopColor="#741a33" /><stop offset="1" stopColor="#360a18" />
        </radialGradient>
        <radialGradient id="shade" cx=".5" cy=".5" r=".72">
          <stop offset=".55" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".55" />
        </radialGradient>
        <pattern id="weave" width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M0 0l4 4M4 0L0 4" stroke="#fff" strokeOpacity=".035" strokeWidth=".7" />
        </pattern>
        <filter id="lift" x="-10%" y="-10%" width="120%" height="130%">
          <feDropShadow dx="0" dy="16" stdDeviation="16" floodOpacity=".65" />
        </filter>
        <filter id="inner"><feGaussianBlur stdDeviation="8" /></filter>
        <clipPath id="feltClip"><rect {...oval(rail)} /></clipPath>
      </defs>
      <rect {...oval(0)} fill="url(#rim)" filter="url(#lift)" />
      <rect {...oval(3)} fill="url(#rail)" />
      <rect {...oval(rail / 2)} fill="none" stroke="#fff" strokeOpacity=".07" strokeWidth={rail / 3} />
      <rect {...oval(rail - 3)} fill="url(#rim)" />
      <rect {...oval(rail)} fill="url(#felt)" />
      <rect {...oval(rail)} fill="url(#weave)" />
      <g clipPath="url(#feltClip)">
        <rect {...oval(rail)} fill="none" stroke="#000" strokeOpacity=".75" strokeWidth="18" filter="url(#inner)" />
      </g>
      <g fill="none" stroke="#eac772" strokeOpacity=".34" strokeWidth="1">
        <rect {...oval(edge + (compact ? 7 : 11))} />
        {Array.from({ length: count }, (_, i) => {
          const [x, y, a] = at((i * total) / count);
          return (
            <g key={i} transform={`translate(${x} ${y}) rotate(${a}) scale(${compact ? 0.72 : 1})`}>
              <path d="M0 7Q-6 1 0-7 6 1 0 7ZM0 7Q-9 6-10-2-3 0 0 7 3 0 10-2 9 6 0 7Z" fill="#eac772" fillOpacity=".08" />
            </g>
          );
        })}
      </g>
      <g fill="none" stroke="#eac772" strokeOpacity=".26" strokeWidth={0.9 / b}>
        {corners.map(([x, y, fx, fy], i) => (
          <g key={i} transform={`translate(${x} ${y}) scale(${b * fx} ${b * fy}) rotate(-45) translate(-20 -28)`}><Paisley /></g>
        ))}
      </g>
      <g transform={`translate(${w / 2} ${h / 2}) scale(${m / 340})`} fill="none" stroke="#eac772" strokeOpacity=".2" strokeWidth={300 / m}>
        <Mandala />
      </g>
      <rect {...oval(rail)} fill="url(#shade)" />
    </svg>
  );
});

/** Avatars: a gem-coloured lotus medallion holding the player's initial. */
const GEMS: [string, string][] = [
  ['#c62a4b', '#5c0c22'], ['#1f6fb0', '#0b2b57'], ['#d9772b', '#6d2a08'], ['#6a3fa8', '#2a1455'],
  ['#1c9480', '#073f3b'], ['#c23d8e', '#561142'], ['#7b8f2c', '#333e0c'], ['#5b6b7c', '#212b38'],
];
export function Avatar({ name, avatar, size }: { name: string; avatar: number; size: number | string }) {
  const [a, b] = GEMS[avatar % GEMS.length];
  const id = `gem${avatar}`;
  return (
    <svg viewBox="-50 -50 100 100" style={{ width: size, height: size, display: 'block' }} aria-hidden>
      <defs>
        <radialGradient id={id} cx=".4" cy=".3" r=".85"><stop stopColor={a} /><stop offset="1" stopColor={b} /></radialGradient>
        <linearGradient id="avrim" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#fbe7ae" /><stop offset=".5" stopColor="#b97f27" /><stop offset="1" stopColor="#f0cd7d" />
        </linearGradient>
      </defs>
      <circle r="50" fill="url(#avrim)" />
      <circle r="45.5" fill={`url(#${id})`} />
      <g fill="none" stroke="#f6de9c" strokeOpacity=".5">
        {Array.from({ length: 12 }, (_, i) => <path key={i} d={petal(30, 44, 7)} transform={`rotate(${i * 30})`} />)}
      </g>
      <text textAnchor="middle" y="15" fontSize="44" fill="#fdf1cc" fontFamily="var(--font-display)">
        {([...name][0] ?? '?').toUpperCase()}
      </text>
    </svg>
  );
}
