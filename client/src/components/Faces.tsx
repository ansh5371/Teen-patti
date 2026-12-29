import { memo, type ReactNode } from 'react';

/** The eight people you can be. Drawn in the same 120 × 120 box and style as Munim ji. */
export const COURT = ['Raja', 'Nawab', 'Colonel', 'Rani', 'Begum', 'Kumari', 'Seth', 'Dadi'];

const GEMS: [string, string][] = [
  ['#c62a4b', '#4a0a1c'], ['#1f6fb0', '#0a2347'], ['#d9772b', '#5c2407'], ['#6a3fa8', '#231047'],
  ['#1c9480', '#063531'], ['#c23d8e', '#470e36'], ['#7b8f2c', '#2a330a'], ['#5b6b7c', '#1b242f'],
];
const GOLD = '#dba63f';
const GILT = '#f6de9c';
const DARK = '#1b1214';
const GREY = '#c9c3bd';

const SHOULDERS = 'M-4 124C0 98 22 91 44 87H76C98 91 120 98 124 124Z';
const JAW = 'M38 44Q39 31 60 30 81 31 82 44V62C82 72 77 80 70 84Q60 88 50 84C43 80 38 72 38 62Z';
const OVAL = 'M40 46Q40 36 60 36 80 36 80 46V59C80 71 70 83 60 86 50 83 40 71 40 59Z';

function Man({ skin, shade, brow = DARK, children }: { skin: string; shade: string; brow?: string; children?: ReactNode }) {
  return (
    <>
      <path d="M46 74V92Q60 102 74 92V74Z" fill={shade} />
      <ellipse cx="36.500" cy="57" rx="4" ry="6.500" fill={skin} /><ellipse cx="83.500" cy="57" rx="4" ry="6.500" fill={skin} />
      <path d={JAW} fill={skin} />
      <ellipse cx="50.500" cy="56" rx="4.200" ry="2.800" fill="#fdf6e6" /><ellipse cx="69.500" cy="56" rx="4.200" ry="2.800" fill="#fdf6e6" />
      <circle cx="51" cy="56" r="2.300" fill={DARK} /><circle cx="70" cy="56" r="2.300" fill={DARK} />
      <path d="M43.500 51Q50 46 57 50L56.500 47.500Q50 43 43 48.500ZM76.500 51Q70 46 63 50L63.500 47.500Q70 43 77 48.500Z" fill={brow} />
      <path d="M60 54L57 66Q60 68.500 63 66" fill="none" stroke={shade} strokeWidth="1.800" strokeLinecap="round" />
      {children}
    </>
  );
}
function Woman({ skin, shade, lips, bindi = true, brow = DARK, children }: { skin: string; shade: string; lips: string; bindi?: boolean; brow?: string; children?: ReactNode }) {
  return (
    <>
      <path d="M50 76V94Q60 101 70 94V76Z" fill={shade} />
      <path d={OVAL} fill={skin} />
      <path d="M44 57Q50 51 56.500 57 50 61 44 57ZM76 57Q70 51 63.500 57 70 61 76 57Z" fill="#fdf6e6" />
      <circle cx="50.500" cy="56.500" r="2.500" fill={DARK} /><circle cx="69.500" cy="56.500" r="2.500" fill={DARK} />
      <path d="M42 56Q49 49.500 57 56.500M78 56Q71 49.500 63 56.500" fill="none" stroke={DARK} strokeWidth="1.900" strokeLinecap="round" />
      <path d="M43.500 49.500Q50 45 56 48.500M76.500 49.500Q70 45 64 48.500" fill="none" stroke={brow} strokeWidth="1.800" strokeLinecap="round" />
      <path d="M60 58L58 67Q60 68.800 62 67" fill="none" stroke={shade} strokeWidth="1.500" strokeLinecap="round" />
      <path d="M53 74.500Q57 72 60 73.500 63 72 67 74.500 60 80.500 53 74.500Z" fill={lips} />
      {bindi && <circle cx="60" cy="46" r="1.900" fill="#a81c3c" />}
      {children}
    </>
  );
}
const Drops = ({ y = 68, gem = '#a81c3c' }: { y?: number; gem?: string }) => (
  <g stroke={GOLD} strokeWidth=".8">{[39, 81].map((x) => <g key={x}><circle cx={x} cy={y - 5} r="2" fill={GOLD} /><path d={`M${x - 4} ${y}h8l-1.500 6h-5Z`} fill={GOLD} /><circle cx={x} cy={y + 9} r="2.200" fill={gem} /></g>)}</g>
);

const PEOPLE: ReactNode[] = [
  // Raja: cream turban, curled moustache, short beard
  <>
    <path d={SHOULDERS} fill="#f3e6c8" stroke={GOLD} /><path d="M42 86Q60 101 78 86L81 97Q60 112 39 97Z" fill="#d9c28c" stroke={GOLD} strokeWidth="1.400" />
    <path d="M40 98Q60 122 80 98" fill="none" stroke="#fff" strokeWidth="3.500" strokeDasharray="0 5" strokeLinecap="round" /><circle cx="60" cy="112" r="4" fill="#1c9480" stroke={GOLD} strokeWidth="1.500" />
    <Man skin="#b97c4d" shade="#96603a">
      <path d="M38 57C40 67 43 70 47 70Q60 66 73 70C77 70 80 67 82 57V64C82 75 77 84 70 88Q60 92 50 88C43 84 38 75 38 64Z" fill={DARK} />
      <path d="M55 76Q60 79 65 76 60 74.500 55 76Z" fill="#8a3a35" />
      <path d="M60 69Q52 65.500 45 70 38 73 34 65 34 77 45 77 54 76.500 60 72.500 66 76.500 75 77 86 77 86 65 82 73 75 70 68 65.500 60 69Z" fill={DARK} />
    </Man>
    <path d="M33 48C26 18 44 7 62 7 84 7 94 22 87 48Q74 35 60 36 46 35 33 48Z" fill="#f7ecd0" />
    <path d="M34 43Q58 31 82 11M37 32Q58 24 74 9M33 48Q62 29 88 28M45 15Q56 13 65 8" fill="none" stroke="#c9a65a" strokeWidth="1.500" />
    <path d="M60 13C55 2 62 -4 72 -2 71 6 66 9 63 15Z" fill="#fff" stroke={GOLD} /><path d="M60 13Q69 22 60 33 51 22 60 13Z" fill={GOLD} stroke="#7a4d10" /><circle cx="60" cy="23" r="3.200" fill="#a81c3c" />
  </>,
  // Nawab: karakul cap, thin moustache, goatee
  <>
    <path d={SHOULDERS} fill="#16243f" stroke={GOLD} strokeWidth="1.200" /><path d="M43 86Q60 99 77 86L79 96Q60 108 41 96Z" fill="#0f1a30" stroke={GOLD} strokeWidth="1.400" />
    <path d="M60 103V124" stroke={GOLD} /><circle cx="60" cy="110" r="2.200" fill={GILT} /><circle cx="60" cy="119" r="2.200" fill={GILT} />
    <path d="M37 40H83V56L80 52 79 42H41L40 52 37 56Z" fill={DARK} />
    <Man skin="#d6a172" shade="#b07d50">
      <path d="M60 71Q53 68.500 46 72.500 53 74 60 72.700 67 74 74 72.500 67 68.500 60 71Z" fill={DARK} />
      <path d="M54 77Q60 80 66 77" fill="none" stroke="#9a4a40" strokeWidth="1.800" strokeLinecap="round" /><path d="M53 82Q60 79 67 82 66 91 60 92 54 91 53 82Z" fill={DARK} />
    </Man>
    <path d="M35 43Q34 22 42 15 60 6 78 15 86 22 85 43 60 32 35 43Z" fill="#3b3338" /><path d="M42 15Q60 24 78 15" fill="none" stroke="#5b5058" strokeWidth="2" />
    <g fill="none" stroke="#57494f" strokeWidth="1.300">{[[44, 24], [53, 21], [62, 22], [71, 22], [78, 27], [41, 33], [50, 30], [59, 29], [68, 30], [77, 35]].map(([x, y]) => <path key={x} d={`M${x} ${y}q3-3 4 0t-3 2`} />)}</g>
  </>,
  // Colonel: silver hair, walrus moustache, monocle, scarlet jacket
  <>
    <path d={SHOULDERS} fill="#8d1a2e" stroke={GOLD} strokeWidth="1.200" /><path d="M43 86Q60 99 77 86L80 97Q60 109 40 97Z" fill="#16243f" stroke={GOLD} strokeWidth="1.600" />
    <path d="M8 104Q18 94 34 94L32 103Q20 103 11 111ZM112 104Q102 94 86 94L88 103Q100 103 109 111Z" fill={GOLD} /><path d="M50 108H70M48 116H72" stroke={GOLD} strokeWidth="2.400" />
    <path d="M36 52C30 26 44 15 60 15S90 26 84 52L80 58 78 42H42L40 58Z" fill={GREY} />
    <Man skin="#dca57c" shade="#b57e57" brow="#aaa29b">
      <path d="M60 69Q50 64 42 72 37 77 32 74 36 85 48 82 56 80 60 76 64 80 72 82 84 85 88 74 83 77 78 72 70 64 60 69Z" fill={GREY} stroke="#8f8882" strokeWidth=".7" />
      <circle cx="70" cy="56" r="7.600" fill="#fff" fillOpacity=".16" stroke={GOLD} strokeWidth="1.900" /><path d="M77 59Q86 74 82 94" fill="none" stroke={GOLD} strokeWidth="1" />
    </Man>
    <path d="M37 47C36 30 46 22 66 22 80 23 84 34 83 47 79 37 72 33 62 33 50 34 42 37 37 47Z" fill="#ded9d3" /><path d="M48 25Q44 30 41 39M56 23Q50 27 46 34" fill="none" stroke="#a59d96" strokeWidth="1.200" />
  </>,
  // Rani: tiara and veil
  <>
    <path d="M26 124C22 70 22 12 60 10 98 12 98 70 94 124Z" fill="#8b2fa0" stroke={GOLD} strokeWidth="1.600" />
    <path d="M34 60C30 26 46 18 60 18S90 26 86 60L88 100H32Z" fill="#20141a" /><path d="M8 124Q18 96 48 90H72Q102 96 112 124Z" fill="#5a1d6b" stroke={GOLD} strokeWidth="1.400" />
    <Woman skin="#c98f62" shade="#a87048" lips="#b3122f" />
    <path d="M38 56C36 34 48 27 60 27S84 34 82 56C78 43 70 37 60 35 50 37 42 43 38 56Z" fill="#20141a" />
    <path d="M37 40Q38 24 46 21L48 27 53 17 57 25 60 10 63 25 67 17 72 27 74 21Q82 24 83 40 60 22 37 40Z" fill={GOLD} stroke="#7a4d10" strokeWidth=".8" /><circle cx="60" cy="21" r="2.800" fill="#1c9480" /><circle cx="49" cy="26" r="1.800" fill="#a81c3c" /><circle cx="71" cy="26" r="1.800" fill="#a81c3c" />
    <Drops gem="#1c9480" /><path d="M46 92Q60 112 74 92" fill="none" stroke={GOLD} strokeWidth="3" /><circle cx="60" cy="104" r="3.600" fill="#a81c3c" stroke={GOLD} />
  </>,
  // Begum: sleek bob, jhoomar and nose ring
  <>
    <path d="M32 50C28 18 46 11 60 11S92 18 88 50Q93 74 86 90H34Q27 74 32 50Z" fill="#2a1410" />
    <path d={SHOULDERS} fill="#0d5b50" stroke={GOLD} strokeWidth="1.200" /><path d="M44 88Q60 112 76 88L80 92Q60 122 40 92Z" fill={GOLD} fillOpacity=".85" />
    <Woman skin="#e0b087" shade="#bd8a62" lips="#c23d4e" bindi={false}><circle cx="55.500" cy="67" r="2.700" fill="none" stroke={GOLD} strokeWidth="1.200" /></Woman>
    <path d="M36 62C32 32 48 23 64 24 80 26 87 38 84 62 81 48 75 41 67 35 60 43 44 46 36 62Z" fill="#2a1410" />
    <path d="M42 28L38 38 46 36Z" fill={GOLD} stroke="#7a4d10" strokeWidth=".6" /><path d="M39 39v6M42 38.500v6M45 37.500v6" stroke={GILT} strokeWidth="1.300" /><circle cx="42" cy="33" r="1.500" fill="#1c9480" />
    <Drops y={70} gem="#1c9480" />
  </>,
  // Kumari: bun wrapped in marigolds
  <>
    <circle cx="60" cy="15" r="15" fill="#20141a" />
    <path d="M36 54C33 26 48 19 60 19S87 26 84 54L82 66H38Z" fill="#20141a" />
    <path d={SHOULDERS} fill="#d13f7f" stroke={GOLD} strokeWidth="1.200" /><path d="M76 87Q50 100 30 124H54Q70 104 92 92Z" fill="#f0a53a" stroke={GOLD} strokeWidth="1.200" />
    <Woman skin="#b97c4d" shade="#96603a" lips="#c23d6e" />
    <path d="M38 55C36 35 48 28 60 27S84 35 82 55C78 43 70 38 60 35 50 38 42 43 38 55Z" fill="#20141a" />
    <g>{Array.from({ length: 9 }, (_, i) => { const a = Math.PI * (1.08 + i * 0.105); const x = 60 + Math.cos(a) * 23; const y = 33 + Math.sin(a) * 13; return <g key={i}><circle cx={x} cy={y} r="4.200" fill={i % 2 ? '#f0a53a' : '#f7c948'} stroke="#c96f12" strokeWidth=".8" /><circle cx={x} cy={y} r="1.500" fill="#c96f12" /></g>; })}</g>
    <path d="M60 28V40" stroke={GOLD} strokeWidth="1.400" /><circle cx="60" cy="41" r="2.300" fill={GOLD} /><Drops />
  </>,
  // Seth: slick hair, dark glasses, gold chain
  <>
    <path d={SHOULDERS} fill="#16110f" stroke={GOLD} strokeWidth="1.200" /><path d="M44 87L60 112 76 87 84 91 66 124H54L36 91Z" fill="#2c2420" stroke={GOLD} strokeWidth=".8" />
    <Man skin="#c48a5b" shade="#a06c42">
      <path d="M38 58C40 68 43 71 48 71Q60 68 72 71C77 71 80 68 82 58V63C82 74 77 82 70 86Q60 90 50 86C43 82 38 74 38 63Z" fill={DARK} fillOpacity=".42" />
      <path d="M52 75Q60 80 69 74" fill="none" stroke="#8a3a35" strokeWidth="2" strokeLinecap="round" /><path d="M50 71Q60 67 70 71 60 70 50 71Z" fill={DARK} />
      <path d="M40 51H58Q59 63 50 63 41 63 40 51ZM62 51H80Q79 63 70 63 61 63 62 51Z" fill="#0b0809" stroke={GOLD} strokeWidth="1.600" /><path d="M58 53Q60 51 62 53M36 53L40 52M84 53L80 52" stroke={GOLD} strokeWidth="1.600" fill="none" /><path d="M44 54L49 60M66 54L71 60" stroke="#fff" strokeOpacity=".4" strokeWidth="1.600" />
    </Man>
    <path d="M36 52C32 26 44 14 64 13 82 14 88 28 84 52L81 45Q80 34 68 33 50 34 41 36L39 46Z" fill={DARK} /><path d="M46 20Q62 14 78 24M44 26Q62 19 80 31" fill="none" stroke="#5a474a" strokeWidth="1.500" />
    <path d="M45 93Q60 121 75 93" fill="none" stroke={GOLD} strokeWidth="3.600" strokeDasharray="4 1.500" />
  </>,
  // Dadi: silver bun, round gold glasses, pearls. Don't be fooled.
  <>
    <circle cx="60" cy="14" r="12" fill="#d8d2cc" /><path d="M36 54C33 26 48 18 60 18S87 26 84 54L82 64H38Z" fill={GREY} />
    <path d={SHOULDERS} fill="#f4ead6" stroke={GOLD} strokeWidth="1.200" /><path d="M78 88Q48 98 26 124H50Q68 104 96 94Z" fill="#a81c3c" stroke={GOLD} strokeWidth="1.400" />
    <Woman skin="#cf9a70" shade="#a87650" lips="#b0504f" brow="#a59d96"><path d="M46 68Q48 73 47 77M74 68Q72 73 73 77" fill="none" stroke="#a87650" strokeWidth="1.300" /></Woman>
    <path d="M38 55C36 35 48 27 60 26S84 35 82 55C78 43 70 37 60 34 50 37 42 43 38 55Z" fill="#e3ded8" /><path d="M58 28Q46 32 41 45M62 28Q74 32 79 45" fill="none" stroke="#aaa29b" strokeWidth="1.200" />
    <circle cx="50" cy="57" r="8.600" fill="#fff" fillOpacity=".14" stroke={GOLD} strokeWidth="1.900" /><circle cx="70" cy="57" r="8.600" fill="#fff" fillOpacity=".14" stroke={GOLD} strokeWidth="1.900" /><path d="M58.600 56Q60 54.500 61.400 56" stroke={GOLD} strokeWidth="1.900" fill="none" />
    <path d="M45 91Q60 108 75 91" fill="none" stroke="#fff" strokeWidth="4.400" strokeDasharray="0 5.200" strokeLinecap="round" /><circle cx="39.500" cy="67" r="2.400" fill="#fff" /><circle cx="80.500" cy="67" r="2.400" fill="#fff" />
  </>,
];

export const Avatar = memo(function Avatar({ avatar, size }: { name?: string; avatar: number; size: number | string }) {
  const i = avatar % PEOPLE.length;
  const [a, b] = GEMS[i];
  return (
    <svg viewBox="0 0 120 120" style={{ width: size, height: size, display: 'block' }} aria-hidden>
      <defs>
        <radialGradient id={`gem${i}`} cx=".5" cy=".3" r=".8"><stop stopColor={a} /><stop offset="1" stopColor={b} /></radialGradient>
        <linearGradient id="avrim" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff3cd" /><stop offset=".35" stopColor="#dba63f" /><stop offset=".6" stopColor="#8f5d18" /><stop offset="1" stopColor="#f6de9c" /></linearGradient>
        <radialGradient id="avshade" cx=".5" cy=".4" r=".62"><stop offset=".7" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".5" /></radialGradient>
        <clipPath id="avclip"><circle cx="60" cy="60" r="53" /></clipPath>
      </defs>
      <circle cx="60" cy="60" r="60" fill="url(#avrim)" />
      <circle cx="60" cy="60" r="55.500" fill="#1a0f12" />
      <g clipPath="url(#avclip)">
        <rect width="120" height="120" fill={`url(#gem${i})`} />
        <g transform="translate(60 63) scale(1.08) translate(-60 -56)">{PEOPLE[i]}</g>
        <circle cx="60" cy="60" r="53" fill="url(#avshade)" />
      </g>
      <circle cx="60" cy="60" r="53" fill="none" stroke={GILT} strokeOpacity=".55" />
    </svg>
  );
});
