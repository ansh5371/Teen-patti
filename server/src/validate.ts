import { z } from 'zod';
import type { Action, AndarAction, JoinRequest } from './protocol.js';

/** Nothing from a client is trusted until it has been through one of these. */

const name = z.string()
  .transform((s) => s.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 14).trim())
  .pipe(z.string().min(1));
const avatar = z.number().int().min(0).max(7);

const variant = z.enum(['classic', 'muflis', 'ak47']);

export const createSchema = z.object({
  name,
  avatar,
  /** Set to play this many computer players at once */
  rivals: z.number().int().min(1).max(5).optional(),
  game: z.literal('andar').optional(),
  variant: variant.optional(),
});

export const joinSchema: z.ZodType<JoinRequest> = z.object({
  code: z.string().transform((s) => s.trim().toUpperCase()).pipe(z.string().regex(/^[A-Z0-9]{6}$/)),
  name,
  avatar,
  token: z.string().max(64).optional(),
  spectate: z.boolean().optional(),
});

export const andarSchema: z.ZodType<AndarAction> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('bet'), spot: z.enum(['andar', 'bahar', 'c5', 'c10', 'c20', 'c21']), amount: z.number().int().positive().max(1000) }),
  ...(['clear', 'repeat', 'ready', 'next', 'rebuy'] as const).map((t) => z.object({ type: z.literal(t) })),
] as never);

const settings = z.object({
  boot: z.number().int().min(1).max(10_000),
  stackX: z.number().int().min(20).max(2_000),
  maxBetX: z.number().int().min(4).max(1_024),
  potLimitX: z.number().int().min(20).max(10_000),
  turnSeconds: z.number().int().min(10).max(60),
  maxBlindTurns: z.number().int().min(0).max(20),
  seenRaise: z.boolean(),
  allowRebuy: z.boolean(),
  variant: variant.default('classic'),
});

const turnId = z.number().int();
export const actionSchema: z.ZodType<Action> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ready'), ready: z.boolean() }),
  z.object({ type: z.literal('start') }),
  z.object({ type: z.literal('settings'), settings }),
  z.object({ type: z.literal('kick'), playerId: z.string().max(16) }),
  z.object({ type: z.literal('toLobby') }),
  z.object({ type: z.literal('resetChips') }),
  z.object({ type: z.literal('addBot') }),
  z.object({ type: z.literal('topUp'), playerId: z.string().max(16) }),
  z.object({ type: z.literal('takeSeat') }),
  z.object({ type: z.literal('standUp') }),
  z.object({ type: z.literal('sitOut'), value: z.boolean() }),
  z.object({ type: z.literal('rebuy') }),
  z.object({ type: z.literal('see') }),
  z.object({ type: z.literal('bet'), raise: z.boolean(), turnId }),
  z.object({ type: z.literal('pack'), turnId }),
  z.object({ type: z.literal('show'), turnId }),
  z.object({ type: z.literal('allIn'), turnId }),
  z.object({ type: z.literal('sideShow'), turnId }),
  z.object({ type: z.literal('sideShowReply'), accept: z.boolean(), turnId }),
]);

export const chatSchema = z.string().transform((s) => s.replace(/[\p{Cc}\s]+/gu, ' ').trim().slice(0, 200));

/** Token bucket: `burst` messages at once, refilled at `perSecond`. */
export function limiter(burst: number, perSecond: number): () => boolean {
  let tokens = burst;
  let last = Date.now();
  return () => {
    const now = Date.now();
    tokens = Math.min(burst, tokens + ((now - last) / 1000) * perSecond);
    last = now;
    if (tokens < 1) return false;
    tokens--;
    return true;
  };
}
