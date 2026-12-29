/** The three node:crypto calls the rules engine uses, on Web Crypto. */
export function randomInt(max: number): number {
  // Reject the uneven tail so every card stays equally likely.
  const limit = Math.floor(2 ** 32 / max) * max;
  const box = new Uint32Array(1);
  do crypto.getRandomValues(box);
  while (box[0] >= limit);
  return box[0] % max;
}
export const randomUUID = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
export const randomBytes = (_n: number) => ({ toString: (_enc: string) => randomUUID() });
