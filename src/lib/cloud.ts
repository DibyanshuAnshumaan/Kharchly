// End-to-end encrypted backups. Everything here happens on the phone: the server only ever receives
// a random-looking address, a proof of ownership, and text that can't be read without the recovery code.

import { diffDays, todayISO, type ISODate } from './dates.ts';
import type { Cloud } from './types.ts';

// No I, L, O or U, so a code can be read out loud and copied by hand.
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const LENGTH = 26; // 130 random bits
const encoder = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b as ArrayBuffer)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const sha256 = async (text: string): Promise<string> => hex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));

async function check(code: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(`kharchly-code|${code}`)));
  return LETTERS[h[0]! & 31]! + LETTERS[h[1]! & 31]!;
}
/** A new recovery code: 26 random letters and digits, and two more that catch typing mistakes. */
export async function newCode(): Promise<string> {
  const code = Array.from(crypto.getRandomValues(new Uint8Array(LENGTH)), (n) => LETTERS[n & 31]).join('');
  return code + (await check(code));
}
export const showCode = (code: string): string => code.match(/.{1,4}/g)?.join('-') ?? code;
/** Forgives spaces, dashes, small letters, and the usual mix-ups of O and 0, and I, L and 1. Null when it isn't a whole, correct code. */
export async function readCode(typed: string): Promise<string | null> {
  const code = typed.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[\s\-–—]/g, '');
  if (code.length !== LENGTH + 2 || [...code].some((c) => !LETTERS.includes(c))) return null;
  return (await check(code.slice(0, LENGTH))) === code.slice(LENGTH) ? code : null;
}

export interface Keys { vault: string; token: string; lock: CryptoKey }
/** Three separate keys from one code. Knowing the first two, as the server does, says nothing about the third. */
export async function keysOf(code: string): Promise<Keys> {
  const base = await crypto.subtle.importKey('raw', encoder.encode(code), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const how = (info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: encoder.encode('kharchly-cloud-backup'), info: encoder.encode(info) });
  const [vault, token, lock] = await Promise.all([
    crypto.subtle.deriveBits(how('address'), base, 128), crypto.subtle.deriveBits(how('ownership'), base, 256),
    crypto.subtle.deriveKey(how('contents'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
  ]);
  return { vault: hex(vault), token: hex(token), lock };
}

const through = async (bytes: Uint8Array, stream: { readable: ReadableStream; writable: WritableStream }): Promise<Uint8Array> =>
  new Uint8Array(await new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream as ReadableWritablePair)).arrayBuffer());
function toText(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const toBytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const FORM = 'k1.';
/** The address is sealed in too, so a backup can't be passed off as someone else's. */
const label = (keys: Keys) => encoder.encode(`${FORM}${keys.vault}`);

export async function seal(plain: string, keys: Keys): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const small = await through(encoder.encode(plain), new CompressionStream('gzip'));
  const shut = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: label(keys) }, keys.lock, small as BufferSource));
  const all = new Uint8Array(iv.length + shut.length);
  all.set(iv); all.set(shut, iv.length);
  return FORM + toText(all);
}
/** Throws when the code is wrong or even one letter has changed. */
export async function unseal(text: string, keys: Keys): Promise<string> {
  if (!text.startsWith(FORM)) throw new Error('unknown form');
  const all = toBytes(text.slice(FORM.length));
  const small = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12), additionalData: label(keys) }, keys.lock, all.subarray(12));
  return new TextDecoder().decode(await through(new Uint8Array(small), new DecompressionStream('gzip')));
}

// ---------- when to back up ----------
const daysSince = (at: number, today: ISODate) => diffDays(todayISO(new Date(at)), today);
/** Counted in calendar days, so Daily means the first time the app is opened that day. A phone whose clock was set back is due too. */
export function isDue(c: Cloud, today: ISODate): boolean {
  if (c.last === null) return true;
  const days = daysSince(c.last, today);
  return days < 0 || days >= c.every;
}
/** Long enough without a backup to tell the person. */
export const isLate = (c: Cloud, today: ISODate): boolean => (c.last === null ? daysSince(c.since, today) >= 3 : daysSince(c.last, today) >= c.every + 3);
/** The server forgets backups nobody has touched for two years, so an unchanged one is sent again twice a year. */
export const isOld = (c: Cloud, today: ISODate): boolean => c.last === null || daysSince(c.last, today) >= 180;

// ---------- talking to the server ----------
export type Trouble = 'offline' | 'missing' | 'big' | 'busy' | 'full' | 'server';
export class CloudError extends Error { constructor(public why: Trouble) { super(why); } }
export interface Stored { at: number; size: number }

async function ask(base: string, keys: Keys, method: string, path = '', body?: string): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(`${base}/v1/${keys.vault}${path}`, { method, headers: { authorization: `Bearer ${keys.token}`, ...(body ? { 'content-type': 'text/plain' } : {}) }, ...(body ? { body } : {}), signal: AbortSignal.timeout(40_000), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' }); // the server never sends anyone elsewhere, so the proof of ownership isn't handed on
  } catch { throw new CloudError('offline'); }
  if (r.ok) return r;
  throw new CloudError(r.status === 404 ? 'missing' : r.status === 413 ? 'big' : r.status === 429 ? 'busy' : r.status === 507 ? 'full' : 'server');
}
export async function upload(base: string, keys: Keys, plain: string): Promise<{ at: number; size: number }> {
  const text = await seal(plain, keys);
  const { at } = await (await ask(base, keys, 'PUT', '', text)).json() as { at: number };
  return { at, size: text.length };
}
export const listStored = async (base: string, keys: Keys): Promise<Stored[]> => ((await (await ask(base, keys, 'GET')).json()) as { backups: Stored[] }).backups;
export const download = async (base: string, keys: Keys, at: number): Promise<string> => unseal(await (await ask(base, keys, 'GET', `/${at}`)).text(), keys);
/** Deleting something that's already gone counts as done. */
export async function removeAll(base: string, keys: Keys): Promise<void> {
  try { await ask(base, keys, 'DELETE'); } catch (e) { if (!(e instanceof CloudError && e.why === 'missing')) throw e; }
}
