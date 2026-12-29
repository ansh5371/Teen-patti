/**
 * Sealed messages between two browsers. The page's live room delivers every
 * message to everybody in it, so what the host sends to one player is encrypted
 * for that player alone (ECDH P-256 + AES-GCM). Without this, anyone could read
 * the other hands in dev tools.
 */
const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (b: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
};
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

const pair = crypto.subtle?.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
export const myPublicKey = async (): Promise<string> =>
  b64(new Uint8Array(await crypto.subtle.exportKey('raw', (await pair).publicKey)));

const shared = new Map<string, Promise<CryptoKey>>();
function keyWith(theirs: string): Promise<CryptoKey> {
  let k = shared.get(theirs);
  if (!k) {
    k = (async () => {
      const pub = await crypto.subtle.importKey('raw', unb64(theirs), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
      return crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, (await pair).privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    })();
    shared.set(theirs, k);
  }
  return k;
}

async function pump(data: Uint8Array<ArrayBuffer>, t: GenericTransformStream): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(t as ReadableWritablePair)).arrayBuffer());
}
const canZip = typeof CompressionStream !== 'undefined';

export async function seal(theirKey: string, value: unknown): Promise<string> {
  let body: Uint8Array<ArrayBuffer> = enc.encode(JSON.stringify(value));
  if (canZip) body = await pump(body, new CompressionStream('deflate-raw'));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const box = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyWith(theirKey), body));
  const out = new Uint8Array(13 + box.length);
  out[0] = canZip ? 1 : 0;
  out.set(iv, 1);
  out.set(box, 13);
  return b64(out);
}

export async function open(theirKey: string, sealed: string): Promise<any> {
  const raw = unb64(sealed);
  let body = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(1, 13) }, await keyWith(theirKey), raw.subarray(13)));
  if (raw[0]) body = await pump(body, new DecompressionStream('deflate-raw'));
  return JSON.parse(dec.decode(body));
}
