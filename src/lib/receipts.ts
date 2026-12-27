// Pictures of receipts and payments. They have a database of their own on this phone, and the app's data doesn't mention
// them: so no backup, export or upload can take one along.
import { useSyncExternalStore } from 'react';
import type { Entry } from './types.ts';

const NAME = 'kharchly-receipts';
/** Most pictures one expense can have. */
export const MOST = 10;
/** What is known about a picture without opening it. `gone` marks one whose expense was just deleted: Undo can still bring it back. */
export interface Receipt { id: string; entryId: string; at: number; size: number; gone?: boolean }
interface Bytes { id: string; type: string; full: ArrayBuffer; small: ArrayBuffer }
/** A picture made ready, but not yet kept: its expense hasn't been saved. */
export interface Fresh { id: string; full: Blob; small: Blob }
export type Picture = Receipt | Fresh;
export const isFresh = (p: Picture): p is Fresh => 'full' in p;

let connection: Promise<IDBDatabase> | null = null;
const open = (): Promise<IDBDatabase> => connection ??= new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open(NAME, 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('list', { keyPath: 'id' }); r.result.createObjectStore('bytes', { keyPath: 'id' }); };
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); connection = null; }; r.result.onclose = () => { connection = null; }; ok(r.result); };
  r.onerror = () => no(r.error); r.onblocked = () => no(new Error('busy'));
}).catch((e) => { connection = null; throw e; });
async function run<T>(mode: IDBTransactionMode, stores: ('list' | 'bytes')[], work: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  const attempt = async () => {
    const tx = (await open()).transaction(stores, mode);
    return new Promise<T | undefined>((ok, no) => { const r = work(tx); tx.oncomplete = () => ok(r?.result); tx.onabort = () => no(tx.error ?? new Error('Not saved')); });
  };
  try { return await attempt(); } catch (e) { // iOS can drop the connection while the app is away. Reopen once.
    if (!['InvalidStateError', 'UnknownError'].includes((e as DOMException | null)?.name ?? '')) throw e;
    connection = null; return attempt();
  }
}

// ---------- the list, in memory ----------
let list: ReadonlyMap<string, Receipt[]> = new Map();
const subs = new Set<() => void>();
const set = (rows: Receipt[]) => {
  const next = new Map<string, Receipt[]>();
  for (const r of rows.filter((x) => !x.gone).sort((a, b) => a.at - b.at)) { const l = next.get(r.entryId); if (l) l.push(r); else next.set(r.entryId, [r]); }
  list = next; for (const s of subs) s();
};
/** Every expense that has pictures, by its id. */
const follow = (cb: () => void) => { subs.add(cb); return () => { subs.delete(cb); }; };
export const useReceipts = (): ReadonlyMap<string, Receipt[]> => useSyncExternalStore(follow, () => list);
export const useHasReceipt = (entryId: string): boolean => useSyncExternalStore(follow, () => list.has(entryId));
export const receiptsNow = (): ReadonlyMap<string, Receipt[]> => list;
export const receiptsOf = (entryId: string): Receipt[] => list.get(entryId) ?? [];
const rows = () => [...list.values()].flat();
export const totalOf = (l: ReadonlyMap<string, Receipt[]>): { count: number; size: number } => { let count = 0, size = 0; for (const x of l.values()) for (const r of x) { count++; size += r.size; } return { count, size }; };
/** Pictures whose expense isn't here any more, for example after an older backup was imported. */
export const strays = (l: ReadonlyMap<string, Receipt[]>, entries: Entry[]): Receipt[] => { if (!l.size) return []; const known = new Set(entries.map((e) => e.id)); return [...l].filter(([id]) => !known.has(id)).flatMap(([, r]) => r); };

/** Reads the list, and finishes deleting what was deleted last time. */
export async function openReceipts(): Promise<void> {
  const all = await run<Receipt[]>('readonly', ['list'], (tx) => tx.objectStore('list').getAll()) ?? [];
  const gone = all.filter((r) => r.gone);
  set([...all, ...rows().filter((r) => !all.some((x) => x.id === r.id))]); // one added in the meantime stays
  if (gone.length) await wipe(gone.map((r) => r.id));
}
const wipe = (ids: string[]) => run('readwrite', ['list', 'bytes'], (tx) => { for (const id of ids) { tx.objectStore('list').delete(id); tx.objectStore('bytes').delete(id); } });
const put = (changed: Receipt[]) => run('readwrite', ['list'], (tx) => { for (const r of changed) tx.objectStore('list').put(r); });

/** What the person did to an expense's pictures: only what was added and taken off, so nothing else can get lost. */
export interface Change { add: Fresh[]; remove: string[] }
export async function changeReceipts(entryId: string, { add, remove }: Change): Promise<void> {
  if (!add.length && !remove.length) return;
  const out = new Set(remove);
  const fresh = await Promise.all(add.slice(0, MOST).map(async (p, i) => ({
    row: { id: p.id, entryId, at: Date.now() + i, size: p.full.size + p.small.size } satisfies Receipt,
    bytes: { id: p.id, type: p.full.type, full: await p.full.arrayBuffer(), small: await p.small.arrayBuffer() } satisfies Bytes,
  })));
  await run('readwrite', ['list', 'bytes'], (tx) => {
    for (const f of fresh) { tx.objectStore('list').put(f.row); tx.objectStore('bytes').put(f.bytes); }
    for (const id of out) { tx.objectStore('list').delete(id); tx.objectStore('bytes').delete(id); }
  });
  set([...rows().filter((r) => !out.has(r.id)), ...fresh.map((f) => f.row)]);
}
const change = async (which: (r: Receipt) => boolean, to: Partial<Receipt>, all = rows()) => {
  const changed = all.filter(which).map((r) => ({ ...r, ...to }));
  if (!changed.length) return;
  set([...all.filter((r) => !which(r)), ...changed]);
  await put(changed);
};
/** Gives an expense's pictures to the one that takes its place. */
export const handOver = (from: string, to: string, ids?: string[]): Promise<void> => change((r) => r.entryId === from && (!ids || ids.includes(r.id)), { entryId: to });
/** Out of sight at once. Undo can still bring them back, until Kharchly is opened again. */
export const hideReceipts = (entryId: string): Promise<void> => change((r) => r.entryId === entryId, { gone: true });
export async function bringReceipts(entryId: string): Promise<void> {
  const all = await run<Receipt[]>('readonly', ['list'], (tx) => tx.objectStore('list').getAll()) ?? [];
  await change((r) => r.entryId === entryId && r.gone === true, { gone: false }, all);
}
export async function removeReceipts(gone: Receipt[]): Promise<void> { const ids = new Set(gone.map((r) => r.id)); await wipe([...ids]); set(rows().filter((r) => !ids.has(r.id))); }
/** Deletes every picture, and the database with it. */
export async function eraseReceipts(): Promise<void> {
  (await connection?.catch(() => null))?.close(); connection = null; set([]);
  await new Promise<void>((ok) => { const r = indexedDB.deleteDatabase(NAME); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
}

/** The picture itself, or its small copy. Null when it isn't there any more. */
export async function pictureOf(p: Picture, small: boolean): Promise<Blob | null> {
  if (isFresh(p)) return small ? p.small : p.full;
  const b = await run<Bytes>('readonly', ['bytes'], (tx) => tx.objectStore('bytes').get(p.id));
  return b ? new Blob([small ? b.small : b.full], { type: b.type }) : null;
}
