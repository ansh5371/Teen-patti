import { animate } from 'framer-motion';
import { memo, useEffect, useRef, useState } from 'react';
import { fmt } from '../lib/hooks';

const DENOMS: [value: number, face: string, dark: string][] = [
  [10000, '#e9bd62', '#8f5d18'], [5000, '#c23d8e', '#6b1a4c'], [1000, '#0f7f86', '#06454a'],
  [500, '#6a3fa8', '#361a66'], [100, '#24232c', '#0a0a0f'], [50, '#1f6fb0', '#0d3763'],
  [10, '#a81c3c', '#560a20'], [5, '#d9772b', '#7a3a0c'], [1, '#dcd2b6', '#94896a'],
];

/** Largest denominations first, as a dealer would cut them. */
export function breakdown(amount: number): { value: number; face: string; dark: string; n: number }[] {
  const out = [];
  for (const [value, face, dark] of DENOMS) {
    const n = Math.floor(amount / value);
    if (n) out.push({ value, face, dark, n });
    amount -= n * value;
  }
  return out;
}

const label = (v: number) => (v >= 1000 ? `${v / 1000}K` : String(v));

/** One chip lying flat, seen at an angle. Drawn at (0, 0), 40 units wide. */
function FlatChip({ face, dark, value, top }: { face: string; dark: string; value: number; top: boolean }) {
  return (
    <g>
      <path d="M-20 0V6A20 9 0 0 0 20 6V0Z" fill={dark} />
      <path d="M-20 0V6A20 9 0 0 0 -17 10.700V4.700ZM-9 8V14A20 9 0 0 0 -3 14.900V8.900ZM9 8V14A20 9 0 0 1 3 14.900V8.900ZM20 0V6A20 9 0 0 1 17 10.700V4.700Z" fill="#fbf4e2" fillOpacity=".85" />
      <ellipse rx="20" ry="9" fill={face} />
      <ellipse rx="20" ry="9" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth=".7" />
      {top && (
        <>
          <ellipse rx="17.500" ry="7.800" fill="none" stroke="#fbf4e2" strokeWidth="3" strokeDasharray="5 6.500" />
          <ellipse rx="12.500" ry="5.500" fill={face} stroke="#f6de9c" strokeWidth=".7" />
          <text y="2.700" textAnchor="middle" fontSize="8" fontWeight="700" fill="#fff" fontFamily="var(--font-sans)">{label(value)}</text>
        </>
      )}
    </g>
  );
}

export const ChipStacks = memo(function ChipStacks({ amount, scale }: { amount: number; scale: number }) {
  const cols = breakdown(amount).slice(0, 5);
  const width = Math.max(44, cols.length * 38 + 6);
  return (
    <svg width={width * scale} height={74 * scale} viewBox={`0 0 ${width} 74`} aria-hidden className="overflow-visible">
      <ellipse cx={width / 2} cy="64" rx={width / 2 + 4} ry="12" fill="#000" opacity=".3" />
      {cols.map((c, i) => {
        const n = Math.min(c.n, 8);
        return (
          <g key={c.value} transform={`translate(${22 + i * 38} ${54 + (i % 2) * 5})`}>
            {Array.from({ length: n }, (_, j) => (
              <g key={j} transform={`translate(${((j * 7) % 3) - 1} ${-j * 5.6})`}>
                <FlatChip {...c} top={j === n - 1} />
              </g>
            ))}
          </g>
        );
      })}
    </svg>
  );
});

/** A chip face-on, for the toss. */
export function RoundChip({ amount, size }: { amount: number; size: number }) {
  const c = breakdown(amount)[0] ?? { value: 1, face: '#dcd2b6', dark: '#94896a' };
  return (
    <svg width={size} height={size} viewBox="-20 -20 40 40" style={{ filter: 'drop-shadow(0 3px 3px rgb(0 0 0 / .5))' }} aria-hidden>
      <circle r="19.500" fill={c.face} stroke={c.dark} />
      <circle r="16.700" fill="none" stroke="#fbf4e2" strokeWidth="5" strokeDasharray="7 10.500" />
      <circle r="12" fill={c.face} stroke="#f6de9c" strokeWidth="1" />
      <text y="4" textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff" fontFamily="var(--font-sans)">{label(c.value)}</text>
    </svg>
  );
}

/** A number that counts to its new value instead of jumping. */
export function Count({ value }: { value: number }) {
  const [shown, set] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const a = animate(from.current, value, {
      duration: 0.7, ease: 'easeOut',
      onUpdate: (v) => { from.current = v; set(v); },
    });
    return () => a.stop();
  }, [value]);
  return <span className="tabular-nums">{fmt(shown)}</span>;
}
