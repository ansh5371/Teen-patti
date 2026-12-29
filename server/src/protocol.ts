/**
 * The wire protocol. Both sides import these types (the client uses
 * `import type`, so no server code ever reaches the browser bundle).
 */

export type Suit = 'S' | 'H' | 'D' | 'C';
/** 2..10, 11 = Jack, 12 = Queen, 13 = King, 14 = Ace */
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
export interface Card {
  rank: Rank;
  suit: Suit;
}

/** Muflis: the weakest hand wins. AK47: aces, kings, fours and sevens are wild. */
export type Variant = 'classic' | 'muflis' | 'ak47';

/** Table settings. Limits are multiples of the boot so they scale with it. */
export interface Settings {
  boot: number;
  /** Starting chips = boot × stackX */
  stackX: number;
  /** Largest single chaal = boot × maxBetX (a blind player's cap is half of it) */
  maxBetX: number;
  /** Once the pot reaches boot × potLimitX, everyone still in must show */
  potLimitX: number;
  turnSeconds: number;
  /** After this many blind bets your cards open by themselves. 0 = no limit */
  maxBlindTurns: number;
  /** Seen players may raise to 4× the stake as well as calling at 2× */
  seenRaise: boolean;
  /** Broke players may take a fresh stack */
  allowRebuy: boolean;
  variant: Variant;
}

export type Phase = 'lobby' | 'hand' | 'result';
export type HandStatus = 'waiting' | 'blind' | 'seen' | 'packed';
export type BetKind = 'boot' | 'blind' | 'chaal' | 'show' | 'sideshow' | 'allin';

export interface PlayerView {
  id: string;
  name: string;
  avatar: number;
  seat: number | null; // null = spectator
  chips: number;
  connected: boolean;
  /** Played by the computer */
  bot: boolean;
  ready: boolean;
  sittingOut: boolean;
  isHost: boolean;
  status: HandStatus;
  /** Chips this player has put in the current pot */
  invested: number;
  lastAction: string | null;
  hasCards: boolean;
  /** Only present when the *recipient* is allowed to see them */
  cards: Card[] | null;
  handName: string | null;
}

/** Everything the recipient may do right now. null = not offered. */
export interface LegalActions {
  see: boolean;
  pack: boolean;
  call: number | null;
  raise: number | null;
  show: number | null;
  /** Why a show is unavailable although only two players are left */
  showHint: string | null;
  sideShow: number | null;
  /** Why a side show is unavailable, for the UI hint */
  sideShowHint: string | null;
  /** Too few chips to call: put the rest in and force a show */
  allIn: number | null;
}

export type ResultReason = 'last-standing' | 'show' | 'pot-limit' | 'all-in';
export interface ResultView {
  reason: ResultReason;
  winners: { id: string; name: string; amount: number }[];
  handName: string | null;
  pot: number;
  nextHandAt: number | null;
}

/** One line of the session leaderboard. Play chips only, purely for bragging. */
export interface BoardRow {
  id: string;
  name: string;
  avatar: number;
  bot: boolean;
  chips: number;
  /** chips minus everything they started with or topped up */
  net: number;
  topUps: number;
  played: number;
  won: number;
  /** Wins in a row right now */
  streak: number;
  bestStreak: number;
  biggestPot: number;
  left: boolean;
}
/** A finished hand. Only says what the whole table saw, so never a folded hand. */
export interface HandRecord {
  handNo: number;
  pot: number;
  winners: string[];
  reason: ResultReason;
  handName: string | null;
}

export interface RoomView {
  code: string;
  phase: Phase;
  settings: Settings;
  youId: string;
  players: PlayerView[];
  handNo: number;
  pot: number;
  /** Current stake in blind units: a blind player calls 1×, a seen player 2× */
  stake: number;
  dealerId: string | null;
  turn: { playerId: string; turnId: number; endsAt: number; seconds: number } | null;
  sideShow: { from: string; to: string } | null;
  legal: LegalActions | null;
  result: ResultView | null;
  board: BoardRow[];
  /** Newest first, last 20 */
  history: HandRecord[];
  /** Server clock, so countdowns are right even if a phone's clock is wrong */
  now: number;
}

/** One-shot happenings that drive animation and sound. */
export type GameEvent =
  | { type: 'deal'; handNo: number }
  | { type: 'bet'; playerId: string; amount: number; kind: BetKind; raise: boolean }
  | { type: 'seen'; playerId: string }
  | { type: 'pack'; playerId: string; auto: boolean }
  | { type: 'sideshow'; stage: 'asked' | 'accepted' | 'declined'; from: string; to: string; loser: string | null }
  /** Sent ONLY to the two players involved in the side show */
  | { type: 'sideshowReveal'; hands: { playerId: string; name: string; cards: Card[]; handName: string }[]; loserId: string }
  | { type: 'result' };

export type Action =
  | { type: 'ready'; ready: boolean }
  | { type: 'start' }
  | { type: 'settings'; settings: Settings }
  | { type: 'kick'; playerId: string }
  | { type: 'toLobby' }
  | { type: 'resetChips' }
  | { type: 'addBot' }
  | { type: 'topUp'; playerId: string }
  | { type: 'takeSeat' }
  | { type: 'standUp' }
  | { type: 'sitOut'; value: boolean }
  | { type: 'rebuy' }
  | { type: 'see' }
  | { type: 'bet'; raise: boolean; turnId: number }
  | { type: 'pack'; turnId: number }
  | { type: 'show'; turnId: number }
  | { type: 'allIn'; turnId: number }
  | { type: 'sideShow'; turnId: number }
  | { type: 'sideShowReply'; accept: boolean; turnId: number };

export interface ChatMessage {
  id: number;
  playerId: string | null; // null = dealer / system line
  name: string;
  avatar: number;
  text: string;
  at: number;
}

export interface JoinRequest {
  code: string;
  name: string;
  avatar: number;
  token?: string;
  spectate?: boolean;
}
export type ErrorCode = 'NO_ROOM' | 'SESSION_EXPIRED' | 'BAD_REQUEST' | 'RULE' | 'BUSY';
export type Ack<T = object> = ({ ok: true } & T) | { ok: false; code: ErrorCode; error: string };
export type Session = { code: string; token: string; playerId: string };

// ───────────────────────── Andar Bahar ─────────────────────────
export type Side = 'andar' | 'bahar';
/** The two sides, then bets on how many cards it takes: 1 to 5, 6 to 10, 11 to 20, 21 or more */
export type Spot = Side | 'c5' | 'c10' | 'c20' | 'c21';
export const ANDAR_CHIPS = [10, 50, 100, 500, 1000];
/**
 * What a winning chip brings back, itself included. Andar gets the first card, so it
 * wins slightly more often (51.5%) and pays slightly less. The rest are bets on how
 * many cards it takes, priced just under their true odds.
 */
export const ANDAR_PAYS: Record<Spot, number> = { andar: 1.9, bahar: 2, c5: 3.5, c10: 4.5, c20: 3.2, c21: 4.5 };
export interface AndarPlayer {
  id: string; name: string; avatar: number; chips: number; bets: Partial<Record<Spot, number>>;
  ready: boolean; won: number; topUps: number; connected: boolean; canRepeat: boolean;
}
export interface AndarView {
  code: string; phase: 'bet' | 'deal' | 'done'; round: number;
  joker: Card; andar: Card[]; bahar: Card[]; winner: Side | null; count: Spot | null;
  /** When betting closes, once somebody is ready */
  closesAt: number | null; nextAt: number | null;
  history: Side[]; youId: string; players: AndarPlayer[]; now: number;
}
export type AndarAction =
  | { type: 'bet'; spot: Spot; amount: number }
  | { type: 'clear' } | { type: 'repeat' } | { type: 'ready' } | { type: 'next' } | { type: 'rebuy' };

export interface ServerToClient {
  andar: (view: AndarView) => void;
  state: (p: { view: RoomView; events: GameEvent[] }) => void;
  chat: (m: ChatMessage) => void;
  chatHistory: (m: ChatMessage[]) => void;
  reaction: (r: { playerId: string; emoji: string }) => void;
  /** This connection is over: removed by the host, or the seat was opened elsewhere */
  bye: (r: { reason: 'kicked' | 'replaced' | 'closed' }) => void;
}
export interface ClientToServer {
  create: (p: { name: string; avatar: number; rivals?: number; game?: 'andar'; variant?: Variant }, ack: (r: Ack<Session>) => void) => void;
  join: (p: JoinRequest, ack: (r: Ack<Session>) => void) => void;
  leave: (ack: (r: Ack) => void) => void;
  action: (a: Action, ack: (r: Ack) => void) => void;
  andarAct: (a: AndarAction, ack: (r: Ack) => void) => void;
  chat: (text: string) => void;
  react: (emoji: string) => void;
}

export const REACTIONS = ['😂', '🔥', '👏', '😱', '😭', '🤑', '🙏', '👑'];
export const MAX_SEATS = 6;
