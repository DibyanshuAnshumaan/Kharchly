import type { PinHash } from './types.ts';

// The lock hides the app from someone holding the phone. It does not encrypt what is stored.
const toText = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)));
const toBytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

// ----- PIN -----
export const PIN_LENGTH = 4;
const ROUNDS = 210_000;
async function hashOf(pin: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return toText(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256));
}
/** Only a salted hash is kept, never the PIN. */
export async function makePin(pin: string): Promise<PinHash> {
  const salt = random(16);
  return { salt: toText(salt), hash: await hashOf(pin, salt, ROUNDS), rounds: ROUNDS };
}
export const isPin = async (pin: string, p: PinHash): Promise<boolean> => (await hashOf(pin, toBytes(p.salt), p.rounds)) === p.hash;

/** Seconds to wait after this many wrong PINs in a row. */
export const waitAfter = (wrong: number): number => (wrong < 5 ? 0 : wrong === 5 ? 30 : wrong === 6 ? 60 : 300);
const KEY = 'kharchly-tries';
export interface Tries { wrong: number; until: number }
/** Kept outside the app's memory, so closing the app doesn't clear the wait. */
export function readTries(): Tries {
  try { const t = JSON.parse(localStorage.getItem(KEY) ?? ''); if (Number.isInteger(t.wrong) && Number.isFinite(t.until)) return t; } catch { /* none yet */ }
  return { wrong: 0, until: 0 };
}
export function noteTry(right: boolean, now = Date.now()): Tries {
  const wrong = right ? 0 : readTries().wrong + 1;
  const t = { wrong, until: now + waitAfter(wrong) * 1000 };
  try { if (right) localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* storage is off */ }
  return t;
}

// ----- Face ID or Touch ID, through a passkey that stays with this phone's owner -----
const WHO = new TextEncoder().encode('kharchly-app-lock'); // the same every time, so turning it on again replaces the old passkey
export async function hasBiometrics(): Promise<boolean> {
  try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; }
}
let asking = 0, askedAt = 0;
/** True while the phone's own Face ID sheet is up, or has just gone. It can make the app look like it was left. */
export const checkingOwner = (): boolean => asking > 0 || Date.now() - askedAt < 1500;
async function during<T>(job: Promise<T>): Promise<T> { asking++; try { return await job; } finally { asking--; askedAt = Date.now(); } }

export async function addPasskey(): Promise<string | null> {
  try {
    const made = await during(navigator.credentials.create({ publicKey: {
      challenge: random(32), rp: { name: 'Kharchly', id: location.hostname }, user: { id: WHO, name: 'Kharchly lock', displayName: 'Kharchly lock' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' }, timeout: 60_000,
    } })) as PublicKeyCredential | null;
    return made && toText(made.rawId);
  } catch (e) { console.warn(e); return null; }
}
/** Asks for a face, a fingerprint or the phone's passcode. True only when the phone says it checked. */
export async function usePasskey(id: string): Promise<boolean> {
  try {
    const got = await during(navigator.credentials.get({ publicKey: {
      challenge: random(32), rpId: location.hostname, userVerification: 'required', timeout: 60_000,
      allowCredentials: [{ type: 'public-key', id: toBytes(id) as BufferSource, transports: ['internal'] }],
    } })) as PublicKeyCredential | null;
    if (!got || toText(got.rawId) !== id) return false;
    const flags = new Uint8Array((got.response as AuthenticatorAssertionResponse).authenticatorData)[32] ?? 0;
    return (flags & 0x04) !== 0; // the "user verified" bit
  } catch (e) { console.warn(e); return false; }
}
