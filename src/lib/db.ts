import type { ISODate } from './dates.ts';
import { emptyData } from './defaults.ts';
import { withTime } from './entries.ts';
import { catchUp } from './recurring.ts';
import type { Account, Category, Data, Entry, Goal, Recurring, Settings } from './types.ts';

const NAME = 'kharchly';
const VERSION = 1;
export const STORES = ['settings', 'categories', 'accounts', 'entries', 'recurring', 'goals'] as const;
export type Store = (typeof STORES)[number];
export type Op = { store: Store; put: { id: string } | Settings } | { store: Store; del: string };

let connection: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      for (const s of STORES) {
        if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: s === 'settings' ? 'key' : 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); connection = null; };
      db.onclose = () => { connection = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Storage is busy in another window'));
  }).catch((e) => { connection = null; throw e; });
  return connection;
}

/** Runs one transaction. All of it is saved, or none of it is. */
async function run<T>(mode: IDBTransactionMode, work: (tx: IDBTransaction) => Promise<T> | T): Promise<T> {
  const attempt = async () => {
    const db = await open();
    const tx = db.transaction([...STORES], mode);
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error('Not saved'));
      tx.onerror = () => reject(tx.error);
    });
    done.catch(() => {});
    let result: T;
    try { result = await work(tx); } catch (e) { try { tx.abort(); } catch { /* already finished */ } throw e; }
    await done;
    return result;
  };
  try { return await attempt(); } catch (e) {
    // iOS can drop the storage connection while the app is in the background. Reopen once.
    const name = (e as DOMException | null)?.name;
    if (name !== 'InvalidStateError' && name !== 'UnknownError') throw e;
    connection = null;
    return attempt();
  }
}

const ask = <T>(req: IDBRequest<T>) => new Promise<T>((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });

async function readAll(tx: IDBTransaction): Promise<Data | null> {
  const [settings, categories, accounts, entries, recurring, goals] = await Promise.all(STORES.map((s) => ask(tx.objectStore(s).getAll())));
  if (!settings?.[0]) return null;
  return {
    settings: { ...emptyData().settings, ...(settings[0] as Settings) }, categories: categories as Category[], accounts: accounts as Account[],
    entries: (entries as Entry[]).map(withTime), recurring: recurring as Recurring[], goals: goals as Goal[],
  };
}

function writeAll(tx: IDBTransaction, data: Data) {
  for (const s of STORES) tx.objectStore(s).clear();
  tx.objectStore('settings').put(data.settings);
  for (const s of ['categories', 'accounts', 'entries', 'recurring', 'goals'] as const) for (const row of data[s]) tx.objectStore(s).put(row);
}

/**
 * Loads everything, sets up a new phone, and adds any recurring expenses that have come due.
 * Reading and adding share one transaction, so two open windows can never add a bill twice.
 */
export function loadAndCatchUp(today: ISODate): Promise<{ data: Data; added: Entry[] }> {
  return run('readwrite', async (tx) => {
    let data = await readAll(tx);
    if (!data) { data = emptyData(); writeAll(tx, data); }
    const due = catchUp(data.recurring, today);
    for (const e of due.entries) tx.objectStore('entries').put(e);
    for (const r of due.rules) tx.objectStore('recurring').put(r);
    if (due.rules.length) {
      const changed = new Map(due.rules.map((r) => [r.id, r]));
      const ids = new Set(due.entries.map((e) => e.id));
      data = { ...data, recurring: data.recurring.map((r) => changed.get(r.id) ?? r), entries: [...data.entries.filter((e) => !ids.has(e.id)), ...due.entries] };
    }
    return { data, added: due.entries };
  });
}

export const write = (ops: Op[]): Promise<void> => run('readwrite', (tx) => {
  for (const op of ops) 'put' in op ? tx.objectStore(op.store).put(op.put) : tx.objectStore(op.store).delete(op.del);
});
export const replaceAll = (data: Data): Promise<void> => run('readwrite', (tx) => writeAll(tx, data));
