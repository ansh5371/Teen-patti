/** True in the single-player build (npm run build:solo), which has no server. */
export const SOLO = import.meta.env.VITE_SOLO === '1';
