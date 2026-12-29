import type {
  Ack, Action, AndarAction, GameEvent, JoinRequest, RoomView, Session,
} from '../../../server/src/protocol';
import { PAGE, PASS_CODE, SOLO_CODE } from './mode';
import { playEvents, sound } from './sound';
import { socket } from './socket';
import { disk, nextId, toast, useStore } from './store';


/** The table we are at. Its token gets us the same seat back after a drop. */
let session: Session | null = null;

type Listener = (events: GameEvent[], view: RoomView) => void;
const listeners = new Set<Listener>();
/** Animations subscribe here; everything else reads the store. */
export function onGameEvents(fn: Listener): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

socket.on('connect', () => {
  useStore.setState({ connected: true });
  if (session) void rejoin(session);
});
socket.on('disconnect', () => useStore.setState({ connected: false }));

socket.on('state', ({ view, events }) => {
  const before = useStore.getState().view;
  const deal = events.find((e) => e.type === 'deal');
  const reveal = events.find((e) => e.type === 'sideshowReveal');
  useStore.setState({
    view,
    clockOffset: view.now - Date.now(),
    ...(deal ? { dealtHand: view.handNo } : {}),
    ...(reveal ? { sideReveal: reveal } : {}),
  });
  playEvents(events, view);
  const mine = view.turn?.playerId === view.youId;
  if (mine && before?.turn?.turnId !== view.turn!.turnId && !deal) {
    sound.turn();
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(60);
  }
  listeners.forEach((fn) => fn(events, view));
});

socket.on('andar', (andar) => useStore.setState({ andar, clockOffset: andar.now - Date.now() }));
socket.on('chatHistory', (chat) => useStore.setState({ chat, unread: 0 }));
socket.on('chat', (m) => {
  const s = useStore.getState();
  const reading = s.chatOpen || (s.chatPanel && s.view?.phase !== 'lobby' && matchMedia('(min-width: 1024px)').matches);
  const hidden = !reading && m.playerId && m.playerId !== s.view?.youId;
  useStore.setState({ chat: [...s.chat.slice(-99), m], unread: s.unread + (hidden ? 1 : 0) });
});
socket.on('reaction', (r) => {
  const id = nextId();
  useStore.setState((s) => ({ reactions: [...s.reactions, { ...r, id }] }));
  setTimeout(() => useStore.setState((s) => ({ reactions: s.reactions.filter((x) => x.id !== id) })), 2400);
});
socket.on('bye', ({ reason }) => {
  if (reason === 'replaced') tab.set(null);
  else forget();
  exitToHome();
  toast({ kicked: 'The host removed you from the table', replaced: 'This seat was opened in another tab', closed: 'The host closed the table' }[reason]);
});

/**
 * sessionStorage belongs to one tab: a refresh keeps the seat, and a second tab
 * is a separate player. localStorage keeps a copy too, so somebody whose phone
 * closed the tab is offered their seat back on the home screen.
 */
const tab = {
  get(): Session | null {
    try { return JSON.parse(sessionStorage.getItem('teenpatti:seat') ?? 'null') as Session | null; } catch { return null; }
  },
  set(s: Session | null): void {
    try {
      if (s) sessionStorage.setItem('teenpatti:seat', JSON.stringify(s));
      else sessionStorage.removeItem('teenpatti:seat');
    } catch { /* storage blocked */ }
  },
};
export const tabSession = () => tab.get();
function forget(): void {
  tab.set(null);
  disk.set('session', null);
}

function enter(s: Session): void {
  session = s;
  if (s.code === SOLO_CODE || s.code === PASS_CODE || !s.token) return; // the game lives in this page, so there's nothing to come back to
  tab.set(s);
  disk.set('session', s);
  if (!PAGE && location.pathname !== `/r/${s.code}`) history.replaceState(null, '', `/r/${s.code}`);
}
function exitToHome(): void {
  session = null;
  useStore.setState({ view: null, andar: null, chat: [], unread: 0, chatOpen: false, sideReveal: null, handover: null });
  if (!PAGE) history.replaceState(null, '', '/');
}

const OFFLINE = { ok: false, code: 'BUSY', error: 'No connection. Check your internet and try again.' } as const;
async function ask<T>(p: Promise<Ack<T>>): Promise<Ack<T>> {
  try {
    return await p;
  } catch {
    return OFFLINE;
  }
}

export async function createRoom(vsComputer = false, passNames: string[] | null = null): Promise<void> {
  useStore.setState({ vsComputer, passNames });
  const r = await ask(socket.timeout(6000).emitWithAck('create', {
    ...useStore.getState().profile,
    variant: useStore.getState().variant,
    ...(vsComputer ? { rivals: useStore.getState().rivals } : {}),
  }));
  if (r.ok) enter(r);
  else toast(r.error);
}

/** Andar Bahar needs no second player: sit down, start, and friends can join whenever. */
export async function openAndar(): Promise<void> {
  const r = await ask(socket.timeout(6000).emitWithAck('create', { ...useStore.getState().profile, game: 'andar' }));
  if (!r.ok) return toast(r.error);
  enter(r);
  if (!PAGE) history.replaceState(null, '', `/r/${r.code}?g=andar`); // so a copied link names the right game
}
export async function andarAct(a: AndarAction): Promise<boolean> {
  const r = await ask(socket.timeout(6000).emitWithAck('andarAct', a));
  if (!r.ok) toast(r.error);
  return r.ok;
}

export async function joinRoom(code: string, spectate = false): Promise<void> {
  const req: JoinRequest = { ...useStore.getState().profile, code, spectate };
  const r = await ask(socket.timeout(6000).emitWithAck('join', req));
  if (r.ok) enter(r);
  else toast(r.error);
}

export const savedSession = () => disk.get<Session | null>('session', null);

/** Take our old seat back. False if it no longer exists. */
export async function rejoin(s: Session): Promise<boolean> {
  const name = useStore.getState().profile.name || 'Player';
  const r = await ask(socket.timeout(6000).emitWithAck('join', { code: s.code, name, avatar: 0, token: s.token }));
  if (r.ok) {
    enter(r);
    return true;
  }
  if (r.code === 'NO_ROOM' || r.code === 'SESSION_EXPIRED') {
    forget();
    if (session) {
      exitToHome();
      toast(r.code === 'NO_ROOM' ? 'That table has closed' : r.error);
    }
  }
  return false;
}

export async function leaveRoom(): Promise<void> {
  await ask(socket.timeout(3000).emitWithAck('leave'));
  forget();
  exitToHome();
}

export async function act(a: Action): Promise<boolean> {
  const r = await ask(socket.timeout(6000).emitWithAck('action', a));
  if (!r.ok) toast(r.error);
  return r.ok;
}
export const sendChat = (text: string) => socket.emit('chat', text);
export const sendReaction = (emoji: string) => socket.emit('react', emoji);
