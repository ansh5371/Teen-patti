import { io, type Socket } from 'socket.io-client';
import type { ClientToServer, ServerToClient } from '../../../server/src/protocol';

/** The solo build swaps this file for solo/socket.ts (see vite.solo.config.ts). */
export const socket: Socket<ServerToClient, ClientToServer> = io(import.meta.env.VITE_SERVER_URL || undefined, {
  transports: ['websocket', 'polling'],
  reconnectionDelay: 500,
  reconnectionDelayMax: 3000,
});
