import { create } from 'zustand';
import type { AndarView, ChatMessage, GameEvent, RoomView, Variant } from '../../../server/src/protocol';

export interface Profile { name: string; avatar: number }
export type SoundStyle = 'casino' | 'royal';
export interface OpenTable { code: string; host: string; seats: number }
export type SideReveal = Extract<GameEvent, { type: 'sideshowReveal' }>;

interface State {
  connected: boolean;
  view: RoomView | null;
  andar: AndarView | null;
  /** Which game the front door is showing */
  game: 'teen' | 'andar';
  /** serverClock - ourClock, in ms */
  clockOffset: number;
  chat: ChatMessage[];
  unread: number;
  chatOpen: boolean;
  /** The desktop side panel */
  chatPanel: boolean;
  cards: 'black' | 'ivory';
  toast: { id: number; text: string } | null;
  profile: Profile;
  muted: boolean;
  /** Computer players in the solo build */
  rivals: number;
  vsComputer: boolean;
  /** Teen Patti variation for the next table opened here */
  variant: Variant;
  /** Names round the table when one phone is shared, else null */
  passNames: string[] | null;
  /** The phone is changing hands: cover the table until this person has it */
  handover: { id: string; name: string; avatar: number; note: string } | null;
  /** One-page build: can we reach other people through this page? */
  online: 'checking' | 'ready' | 'off';
  tables: OpenTable[];
  hostBlocked: boolean;
  soundStyle: SoundStyle;
  volume: number;
  /** Tanpura and sitar in the background */
  music: boolean;
  /** The dealer speaks aloud */
  dealerVoice: boolean;
  /** Hand whose deal we watched live. After a reconnect cards just appear instead. */
  dealtHand: number;
  sideReveal: SideReveal | null;
  reactions: { id: number; playerId: string; emoji: string }[];
}

/** Private browsing can make localStorage throw, so every access is guarded. */
export const disk = {
  get<T>(key: string, fallback: T): T {
    try {
      const v = localStorage.getItem(`teenpatti:${key}`);
      return v ? (JSON.parse(v) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown): void {
    try {
      if (value === null) localStorage.removeItem(`teenpatti:${key}`);
      else localStorage.setItem(`teenpatti:${key}`, JSON.stringify(value));
    } catch { /* not remembered, that's all */ }
  },
};

export const useStore = create<State>(() => ({
  connected: false,
  view: null,
  andar: null,
  game: disk.get<'teen' | 'andar'>('game', 'teen'),
  clockOffset: 0,
  chat: [],
  unread: 0,
  chatOpen: false,
  chatPanel: disk.get('chatPanel', true),
  cards: disk.get<'black' | 'ivory'>('cards', 'black'),
  toast: null,
  profile: disk.get<Profile>('profile', { name: '', avatar: Math.floor(Math.random() * 8) }),
  muted: disk.get('muted', false),
  rivals: disk.get('rivals', 3),
  vsComputer: false,
  variant: disk.get<Variant>('variant', 'classic'),
  passNames: null,
  handover: null,
  online: 'checking',
  tables: [],
  hostBlocked: false,
  soundStyle: disk.get<SoundStyle>('soundStyle', 'casino'),
  volume: disk.get('volume', 0.6),
  dealerVoice: disk.get('dealerVoice', true),
  music: disk.get('music', false),
  dealtHand: 0,
  sideReveal: null,
  reactions: [],
}));

export function setCards(cards: 'black' | 'ivory'): void {
  document.documentElement.dataset.cards = cards;
  useStore.setState({ cards });
  disk.set('cards', cards);
}
document.documentElement.dataset.cards = useStore.getState().cards;

export function setChatPanel(chatPanel: boolean): void {
  useStore.setState({ chatPanel, ...(chatPanel ? { unread: 0 } : {}) });
  disk.set('chatPanel', chatPanel);
}

let ids = 0;
export const nextId = () => ++ids;

export function toast(text: string): void {
  const id = nextId();
  useStore.setState({ toast: { id, text } });
  setTimeout(() => {
    if (useStore.getState().toast?.id === id) useStore.setState({ toast: null });
  }, 3200);
}

export function saveProfile(p: Partial<Profile>): void {
  const profile = { ...useStore.getState().profile, ...p };
  useStore.setState({ profile });
  disk.set('profile', profile);
}
