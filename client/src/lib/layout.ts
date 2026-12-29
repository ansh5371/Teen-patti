import type { PlayerView } from '../../../server/src/protocol';

export interface Pt { x: number; y: number }
export interface TableLayout {
  w: number;
  h: number;
  /** The table's outer edge */
  table: { x: number; y: number; w: number; h: number };
  pot: Pt;
  me: Pt;
  /** Where the dealer sits, and where cards are thrown from */
  dealer: Pt & { size: number };
  seats: Pt[];
  compact: boolean;
  /** A phone on its side: very wide, very short */
  squat: boolean;
}

/**
 * Where opponents sit, as fractions of the table rectangle. You are always at
 * the bottom; the list runs clockwise from your left, the direction of play.
 * Spots depend on the head count, so two players always face each other.
 */
const WIDE: [number, number][][] = [
  [],
  [[0.5, 0]],
  [[0.13, 0.12], [0.87, 0.12]],
  [[0.01, 0.42], [0.5, 0], [0.99, 0.42]],
  [[0.01, 0.55], [0.24, 0.02], [0.76, 0.02], [0.99, 0.55]],
  [[0.03, 0.68], [0.1, 0.14], [0.5, 0], [0.9, 0.14], [0.97, 0.68]],
  [[0.03, 0.68], [0.08, 0.18], [0.35, 0], [0.65, 0], [0.92, 0.18], [0.97, 0.68]],
];
const TALL: [number, number][][] = [
  [],
  [[0.5, 0]],
  [[0.03, 0.28], [0.97, 0.28]],
  [[0, 0.42], [0.5, 0], [1, 0.42]],
  [[0, 0.61], [0.05, 0.17], [0.95, 0.17], [1, 0.61]],
  [[0, 0.68], [0, 0.29], [0.5, 0], [1, 0.29], [1, 0.68]],
  [[0, 0.66], [0, 0.35], [0.2, 0.03], [0.8, 0.03], [1, 0.35], [1, 0.66]],
];

export function layoutTable(w: number, h: number, opponents: number): TableLayout {
  const compact = w < 640 || h < 330;
  const wide = w > h * 1.1;
  const squat = wide && h < 330; // a phone on its side
  const pod = compact ? { x: 48, top: squat ? 30 : 40, bottom: squat ? 92 : 80 } : { x: 74, top: 52, bottom: 74 };

  const tw = wide ? Math.min(w - pod.x * 1.7, h * 2.3) : Math.min(w - pod.x * 1.5, h * 0.95);
  const top = squat ? 24 : compact ? 34 : 50;
  const table = { x: (w - tw) / 2, y: top, w: tw, h: h - top - (wide && !compact ? 4 : 8) };

  const seats = (wide ? WIDE : TALL)[Math.min(opponents, 6)].map(([fx, fy]) => ({
    // Squat tables pull the upper corners inward, clear of the seats below them.
    x: Math.min(w - pod.x, Math.max(pod.x, table.x + (squat && fy < 0.2 ? 0.5 + (fx - 0.5) * 0.82 : fx) * table.w)),
    y: Math.min(h - pod.bottom, Math.max(pod.top, table.y + fy * table.h)),
  }));
  let potY = squat ? h - 62 : table.y + table.h * (wide ? 0.5 : opponents === 5 ? 0.485 : opponents % 2 ? 0.54 : 0.42);
  // The dealer stands behind the pot when there's a clear stretch of felt there.
  // Otherwise he takes the empty top-left corner.
  const ceiling = opponents % 2 || opponents > 5 ? 172 : table.y + 26;
  if (!compact) potY += 22;
  const gap = potY - 78 - ceiling;
  const size = Math.min(132, gap - 8);
  const dealer = !compact && size >= 84
    ? { x: w / 2, y: ceiling + gap / 2, size }
    : { x: compact ? 38 : 50, y: compact ? 36 : 44, size: compact ? 64 : 80 };
  return {
    w, h, table, seats, compact, squat, dealer,
    pot: { x: w / 2, y: potY },
    me: { x: w / 2, y: h + 30 },
  };
}

/** Opponents in clockwise order starting from the seat after yours. */
export function opponentsOf(players: PlayerView[], youId: string): PlayerView[] {
  const seated = players.filter((p) => p.seat !== null);
  const mySeat = seated.find((p) => p.id === youId)?.seat ?? -1;
  const key = (p: PlayerView) => (p.seat! - mySeat - 1 + 12) % 6;
  return seated.filter((p) => p.id !== youId).sort((a, b) => key(a) - key(b));
}
