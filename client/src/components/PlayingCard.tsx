import { memo } from 'react';
import { WILD } from '../../../server/src/game/handRank';
import type { Card, Suit } from '../../../server/src/protocol';
import { Mandala, Paisley } from './ornaments';

export const SUIT_PATH: Record<Suit, string> = {
  H: 'M16 29C6 21 2 16 2 10.5A7.2 7.2 0 0 1 16 8.2 7.2 7.2 0 0 1 30 10.5C30 16 26 21 16 29Z',
  D: 'M16 2Q20.5 10 27 16 20.5 22 16 30 11.5 22 5 16 11.5 10 16 2Z',
  S: 'M16 2C22 9 30 14 30 20A6.5 6.5 0 0 1 17.8 23.2Q18 28 21 30H11Q14 28 14.2 23.2A6.5 6.5 0 0 1 2 20C2 14 10 9 16 2Z',
  C: 'M16 2A6.6 6.6 0 0 1 21.4 12.4 6.6 6.6 0 1 1 17.8 21.8Q18 28 21 30H11Q14 28 14.2 21.8A6.6 6.6 0 1 1 10.6 12.4 6.6 6.6 0 0 1 16 2Z',
};
const RED = 'var(--ink-red)';
const BLACK = 'var(--ink-black)';
const GEM = '#b3122f'; // lips and jewels stay ruby on any card
const LABEL: Record<number, string> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const WORD: Record<number, string> = { 11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace' };
const SUIT_WORD: Record<Suit, string> = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
export const cardLabel = (c: Card) => `${WORD[c.rank] ?? c.rank} of ${SUIT_WORD[c.suit]}`;

/** Suit symbol centred on (x, y), `s` units tall. */
function Pip({ suit, x, y, s, flip }: { suit: Suit; x: number; y: number; s: number; flip?: boolean }) {
  return <path d={SUIT_PATH[suit]} transform={`translate(${x} ${y}) rotate(${flip ? 180 : 0}) scale(${s / 28}) translate(-16 -16)`} />;
}

const L = 33, M = 50, R = 67;
const PIPS: Record<number, [number, number][]> = {
  2: [[M, 30], [M, 110]],
  3: [[M, 30], [M, 70], [M, 110]],
  4: [[L, 30], [R, 30], [L, 110], [R, 110]],
  5: [[L, 30], [R, 30], [M, 70], [L, 110], [R, 110]],
  6: [[L, 30], [R, 30], [L, 70], [R, 70], [L, 110], [R, 110]],
  7: [[L, 30], [R, 30], [M, 50], [L, 70], [R, 70], [L, 110], [R, 110]],
  8: [[L, 30], [R, 30], [M, 50], [L, 70], [R, 70], [M, 90], [L, 110], [R, 110]],
  9: [[L, 28], [R, 28], [L, 56], [R, 56], [M, 70], [L, 84], [R, 84], [L, 112], [R, 112]],
  10: [[L, 28], [R, 28], [M, 42], [L, 56], [R, 56], [L, 84], [R, 84], [M, 98], [L, 112], [R, 112]],
};

/** Court figures as Mughal-miniature busts. Only the top half is drawn, then mirrored. */
function Court({ rank, suit }: { rank: number; suit: Suit }) {
  const red = suit === 'H' || suit === 'D';
  const robe = red ? '#b3213f' : '#1f69a0';
  const cloth = red ? '#e08a2e' : '#7a4bb5';
  const skin = '#c98d5f';
  const gold = '#dba63f';
  const half = (
    <g>
      {rank === 12 && <path d="M36 40C34 20 66 20 64 40L70 70H30Z" fill="#241a1c" />}
      <path d="M22 70Q24 57 41 53H59Q76 57 78 70Z" fill={robe} />
      <path d="M41 53L50 69 59 53 56 50H44Z" fill={rank === 12 ? skin : '#fbf4e2'} />
      <path d="M41 53L50 69 59 53M27 70Q29 61 42 57M73 70Q71 61 58 57" fill="none" stroke={gold} strokeWidth="1.8" />
      <rect x="45.5" y="45" width="9" height="9" rx="3" fill="#b67c50" />
      <path d="M40.5 36C40.5 27 59.500 27 59.5 36 59.5 45 55 50.500 50 50.500S40.500 45 40.500 36Z" fill={skin} />
      <g fill="#241a1c">
        <ellipse cx="46" cy="37.600" rx="1.700" ry="1.100" /><ellipse cx="54" cy="37.600" rx="1.700" ry="1.100" />
        <path d="M43 35.500q3-2.200 5.500-.4-2.600-.8-5.500.4ZM57 35.500q-3-2.200-5.500-.4 2.600-.8 5.500.4Z" />
      </g>
      <path d="M50 37.500v4.200l-1.200.5" fill="none" stroke="#8a5530" strokeWidth=".8" />
      {rank === 12 ? (
        <>
          <path d="M47.500 45.500q2.500 2 5 0-2.500-1.400-5 0Z" fill={GEM} />
          <path d="M34 48C31 24 42 19 50 19S69 24 66 48C64 32 58 29 50 29S36 32 34 48Z" fill={cloth} stroke={gold} strokeWidth="1.200" />
          <path d="M50 28v4" stroke={gold} strokeWidth="1" /><circle cx="50" cy="33" r="1.700" fill={gold} />
          <path d="M40 21L42 13 46 18 50 9 54 18 58 13 60 21Q50 16 40 21Z" fill={gold} stroke="#8f5d18" strokeWidth=".6" />
          <circle cx="50" cy="16" r="1.600" fill={GEM} />
          <circle cx="40.500" cy="43" r="1.700" fill={gold} /><circle cx="59.500" cy="43" r="1.700" fill={gold} />
          <path d="M43 55q7 7 14 0" fill="none" stroke={gold} strokeWidth="1.600" />
        </>
      ) : (
        <>
          {rank === 13 && <path d="M40.500 38Q41 55 50 56 59 55 59.500 38 58 44 54 43.500H46Q42 44 40.500 38Z" fill="#2b2023" />}
          <path d="M50 43.200Q46 41.800 42.500 44.600 47 46 50 44.400 53 46 57.500 44.600 54 41.800 50 43.200Z" fill="#241a1c" />
          {rank === 13 && <path d="M47.500 46.200q2.500 1.400 5 0" stroke="#c0605a" strokeWidth="1.200" fill="none" />}
          <path d={rank === 13 ? 'M37 35Q33 15 50 14 67 15 63 35 57 28 50 28 43 28 37 35Z' : 'M38 34Q33 22 47 18 64 15 65 27 64 32 62 34 56 28 50 29 43 29 38 34Z'} fill={cloth} />
          <path d="M37.500 32Q48 27 60 17M42 29Q54 25 63 23M40 22Q50 18 57 16" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="1" />
          <path d={rank === 13 ? 'M50 20Q48 9 57 6 60 10 54 15 52 17 51 21Z' : 'M61 20Q66 15 66 9 60 11 59 18Z'} fill="#fbf4e2" stroke={gold} strokeWidth=".8" />
          <path d="M50 18.500q4 4 0 8.500-4-4.500 0-8.500Z" fill={gold} stroke="#8f5d18" strokeWidth=".5" /><circle cx="50" cy="23" r="1.400" fill={GEM} />
          <circle cx="40" cy="43" r="1.400" fill={gold} /><circle cx="60" cy="43" r="1.400" fill={gold} />
        </>
      )}
    </g>
  );
  return (
    <g>
      <rect x="21" y="14" width="58" height="112" rx="3" fill={red ? 'var(--court-red)' : 'var(--court-black)'} stroke={gold} strokeWidth="1.200" />
      <g>{half}</g>
      <g transform="rotate(180 50 70)">{half}</g>
      <path d="M21 70h58" stroke={gold} strokeWidth="2.200" />
      <g fill={red ? RED : BLACK}><Pip suit={suit} x={30} y={24} s={11} /><Pip suit={suit} x={70} y={116} s={11} flip /></g>
    </g>
  );
}

const Stock = () => (
  <defs>
    <linearGradient id="stock" x1="0" y1="0" x2="1" y2="1">
      <stop style={{ stopColor: 'var(--face-1)' }} /><stop offset="1" style={{ stopColor: 'var(--face-2)' }} />
    </linearGradient>
  </defs>
);

export const CardFace = memo(function CardFace({ card, small }: { card: Card; small?: boolean }) {
  const { rank, suit } = card;
  const ink = suit === 'H' || suit === 'D' ? RED : BLACK;
  const label = LABEL[rank] ?? String(rank);
  if (small) {
    // Pips are mush at 40px, so opponents' cards get one big index instead.
    return (
      <svg viewBox="0 0 100 140" role="img" aria-label={cardLabel(card)}>
        <Stock />
        <rect width="100" height="140" fill="url(#stock)" />
        <g fill={ink}>
          <text x="50" y="66" textAnchor="middle" fontSize="68" letterSpacing={rank === 10 ? -8 : 0} fontWeight="700" fontFamily="var(--font-sans)">{label}</text>
          <Pip suit={suit} x={50} y={103} s={52} />
        </g>
      </svg>
    );
  }
  const corner = (
    <g>
      <text x="11.500" y="21" textAnchor="middle" fontSize="21" fontWeight="700" letterSpacing={rank === 10 ? -2 : 0} fontFamily="var(--font-sans)">{label}</text>
      <Pip suit={suit} x={11.5} y={32} s={12.5} />
    </g>
  );
  return (
    <svg viewBox="0 0 100 140" role="img" aria-label={cardLabel(card)}>
      <Stock />
      <rect width="100" height="140" fill="url(#stock)" />
      {rank >= 11 && rank <= 13 && <Court rank={rank} suit={suit} />}
      <g fill={ink}>
        {corner}
        <g transform="rotate(180 50 70)">{corner}</g>
        {PIPS[rank]?.map(([x, y], i) => <Pip key={i} suit={suit} x={x} y={y} s={19} flip={y > 70} />)}
        {rank === 14 && (
          <>
            <g transform="translate(50 70) scale(.33)" fill="none" stroke="#dba63f" strokeWidth="2.500"><Mandala /></g>
            <circle cx="50" cy="70" r="21" fill="var(--face-2)" />
            <Pip suit={suit} x={50} y={70} s={34} />
          </>
        )}
      </g>
    </svg>
  );
});

export const CardBack = memo(function CardBack() {
  return (
    <svg viewBox="0 0 100 140" aria-hidden>
      <defs>
        <radialGradient id="back" cx=".5" cy=".45" r=".8"><stop stopColor="#3a2f36" /><stop offset="1" stopColor="#0b080a" /></radialGradient>
        <pattern id="lattice" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0H10M0 0V10" stroke="#e9bd62" strokeOpacity=".3" strokeWidth=".8" /><circle cx="5" cy="5" r=".9" fill="#e9bd62" fillOpacity=".45" />
        </pattern>
      </defs>
      <rect width="100" height="140" fill="#0b080a" />
      <rect x="4" y="4" width="92" height="132" rx="5" fill="url(#back)" />
      <rect x="4" y="4" width="92" height="132" rx="5" fill="url(#lattice)" />
      <g fill="none" stroke="#f0cd7d">
        <rect x="7.500" y="7.500" width="85" height="125" rx="3.500" strokeWidth="1.500" />
        <rect x="10.500" y="10.500" width="79" height="119" rx="2" strokeWidth=".6" />
        <g strokeWidth="2" fill="#1a1318">
          {[[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sy]) => (
            <g key={`${sx}${sy}`} transform={`translate(50 70) scale(${sx} ${sy}) translate(-36 -56) scale(.5) rotate(-18 20 28)`}><Paisley /></g>
          ))}
        </g>
        <circle cx="50" cy="70" r="29" fill="#1a1318" strokeWidth="1.400" />
        <g transform="translate(50 70) scale(.27)" strokeWidth="3"><Mandala /></g>
      </g>
    </svg>
  );
});

/** A card with two real sides. Setting `card` + `faceUp` turns it over in 3D. */
export function PlayingCard({ card, faceUp, width, small, won, delay = 0, slow, wild }: {
  /** AK47 table: mark the cards that can be anything */
  wild?: boolean;
  card: Card | null; faceUp: boolean; width: string; small?: boolean; won?: boolean; delay?: number; slow?: boolean;
}) {
  const up = faceUp && !!card;
  return (
    <div className={`card3d ${won ? 'card-won' : ''}`} style={{ width }}>
      <div className={`card3d-inner ${up ? 'up' : ''}`} style={{ transitionDelay: `${delay}s`, ['--flip' as string]: `${delay + (slow ? 0.5 : 0)}s`, ...(slow ? { transitionDuration: '1.15s', transitionTimingFunction: 'cubic-bezier(.75,.02,.3,1)' } : {}) }}>
        <div className="card3d-side"><CardBack /></div>
        <div className="card3d-side card3d-front">{card && <CardFace card={card} small={small} />}{wild && card && WILD.includes(card.rank) && <span className="wild" aria-label="Wild" />}</div>
      </div>
    </div>
  );
}
