import { useStore } from './store';

/** True in the one-page build (npm run build:page), which has no game server. */
export const PAGE = import.meta.env.VITE_PAGE === '1';
/** Where that page lives, for invite links. */
export const PAGE_URL: string = import.meta.env.VITE_PAGE_URL ?? '';
export const SOLO_CODE = 'SOLO';
/** Playing against the computer only: no code, no invites, no chat box. */
export const useSolo = () => useStore((s) => s.view?.code === SOLO_CODE);
