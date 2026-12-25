// Cloud Backup's schedule. iPhones don't let web apps work in the background, so it runs when Kharchly is open.
import { useSyncExternalStore } from 'react';
import { contentOf, makeCloudBackup, parseBackup, type ParsedBackup } from './backup.ts';
import * as C from './cloud.ts';
import { todayISO } from './dates.ts';
import { getState, patchSettings, restore } from './store.ts';
import type { Cloud, Every } from './types.ts';

export const HAS_CLOUD = __CLOUD__ !== '';

interface Now { busy: boolean; trouble: C.Trouble | null }
let now: Now = { busy: false, trouble: null };
const subs = new Set<() => void>();
const set = (next: Partial<Now>) => { now = { ...now, ...next }; for (const s of subs) s(); };
/** What Cloud Backup is doing, and what went wrong the last time it tried. */
export const useCloudNow = (): Now => useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => now);

let known: { code: string; keys: Promise<C.Keys> } | null = null;
const keysFor = (code: string) => (known?.code === code ? known : (known = { code, keys: C.keysOf(code) })).keys;
const cloudNow = () => getState().data.settings.cloud;
const whyOf = (e: unknown): C.Trouble => { if (e instanceof C.CloudError) return e.why; console.error(e); return 'server'; };

/** One job at a time. Gives null when it worked. */
async function job(work: () => Promise<void>): Promise<C.Trouble | null> {
  set({ busy: true });
  let trouble: C.Trouble | null = null;
  try { await work(); } catch (e) { trouble = whyOf(e); }
  set({ busy: false, trouble });
  return trouble;
}
async function send(): Promise<void> {
  const { data } = getState(); const cloud = data.settings.cloud;
  if (!cloud) return;
  const print = await C.sha256(contentOf(data));
  const { at } = await C.upload(__CLOUD__, await keysFor(cloud.code), makeCloudBackup(data, cloud.every));
  const still = cloudNow(); // the schedule may have changed meanwhile
  if (still?.code === cloud.code) await patchSettings({ cloud: { ...still, last: at, print } });
}

let tried = 0;
/** Backs up if it's time to and something has changed. `again` skips the wait after a failed try. */
export async function autoBackup(again = false): Promise<void> {
  const { status, data } = getState(); const { cloud } = data.settings; const today = todayISO();
  if (!HAS_CLOUD || status !== 'ready' || !cloud || now.busy || document.visibilityState === 'hidden' || !C.isDue(cloud, today)) return;
  if (!again && Math.abs(Date.now() - tried) < 600_000) return;
  tried = Date.now();
  if (!navigator.onLine) { set({ trouble: 'offline' }); return; }
  await job(async () => {
    if (cloud.print && !C.isOld(cloud, today) && (await C.sha256(contentOf(data))) === cloud.print) return;
    await send();
  });
}
/** Backs up because the person asked. 'same' means the newest backup already holds everything. */
export async function backUpNow(): Promise<C.Trouble | 'same' | null> {
  const cloud = cloudNow();
  if (!cloud || now.busy) return null;
  let same = false;
  const trouble = await job(async () => {
    if (cloud.print && (await C.sha256(contentOf(getState().data))) === cloud.print) {
      try { same = (await C.listStored(__CLOUD__, await keysFor(cloud.code))).some((b) => b.at === cloud.last); } catch (e) { if (whyOf(e) !== 'missing') throw e; }
    }
    if (!same) await send();
  });
  return trouble ?? (same ? 'same' : null);
}

export async function startCloud(code: string, every: Every): Promise<C.Trouble | null> {
  if (!(await patchSettings({ cloud: { code, every, since: Date.now(), last: null, print: null } }))) return 'server';
  return job(send);
}
export const stopCloud = (): Promise<boolean> => patchSettings({ cloud: null });
/** Deletes every copy on the server, then turns Cloud Backup off. Leaves it on when the server can't be reached. */
export function deleteCloud(): Promise<C.Trouble | null> {
  return job(async () => {
    const cloud = cloudNow();
    if (!cloud) return;
    await C.removeAll(__CLOUD__, await keysFor(cloud.code));
    await stopCloud();
  });
}

export const listFor = async (code: string): Promise<C.Stored[]> => C.listStored(__CLOUD__, await keysFor(code));
/** Fetches one backup and checks it. Nothing on the phone changes yet. */
export async function fetchBackup(code: string, at: number): Promise<ParsedBackup> {
  let text: string;
  try { text = await C.download(__CLOUD__, await keysFor(code), at); } catch (e) {
    if (e instanceof C.CloudError) throw e;
    return { ok: false, error: "This backup can't be opened. Try an older one." };
  }
  return parseBackup(text);
}
/** Puts a backup on this phone. With a typed-in code, Cloud Backup also carries on from here with that code. */
export function applyBackup(parsed: Extract<ParsedBackup, { ok: true }>, typed: { code: string; newest: number } | null): Promise<boolean> {
  const cloud: Cloud | undefined = typed ? { code: typed.code, every: parsed.every ?? 7, since: Date.now(), last: typed.newest, print: null } : undefined;
  return restore(parsed.data, cloud);
}
