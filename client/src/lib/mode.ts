import { useStore } from './store';

/** True in the one-page build (npm run build:page), which has no game server. */
export const PAGE = import.meta.env.VITE_PAGE === '1';
/** Where that page lives, for invite links. */
export const PAGE_URL: string = import.meta.env.VITE_PAGE_URL ?? '';
/** If set, the one-page build sends people to the server version for online tables. */
export const ONLINE_URL: string = import.meta.env.VITE_ONLINE_URL ?? '';
export const SOLO_CODE = 'SOLO';
export const PASS_CODE = 'PASS';
/** Nobody else is connected (computer players or one shared phone): no code, invites or chat box. */
export const useSolo = () => useStore((s) => s.view?.code === SOLO_CODE || s.view?.code === PASS_CODE);
/** Several people sharing one phone. */
export const usePass = () => useStore((s) => s.view?.code === PASS_CODE);
/** Clocks longer than this mean "no clock". */
export const NO_CLOCK = 3600;
