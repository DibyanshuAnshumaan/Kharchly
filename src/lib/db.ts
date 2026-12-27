import type { ISODate } from './dates.ts';
import { emptyData } from './defaults.ts';
import { unpack } from './pack.ts';
import { catchUp } from './recurring.ts';
import type { Account, Category, Data, Entry, Flow, Goal, Person, Recurring, Settings } from './types.ts';
import { upAccount, upCategory, upEntry, upFlow, upRecurring, upSettings } from './upgrade.ts';

const NAME = 'kharchly';
const VERSION = 4; // 2 added flows, 3 added people, 4 added the packed copy. public/theme.js opens the same version.
export const STORES = ['settings', 'categories', 'accounts', 'entries', 'recurring', 'goals', 'flows', 'people'] as const;
export type Store = (typeof STORES)[number];
/** Holds the packed copy of all expenses, while there is one, and the number of the last change to them. */
const PACK = 'pack';
interface Note { key: 'entries' | 'change'; text?: string; id?: string }
export type Row = Category | Account | Entry | Recurring | Goal | Flow | Person;
export type Op = { store: Store; put: Row | Settings } | { store: Store; del: string };

const ALL = [...STORES, PACK] as const;

let connection: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(PACK)) req.result.createObjectStore(PACK, { keyPath: 'key' });
      for (const s of STORES) {
        if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: s === 'settings' ? 'key' : 'id' });
      }
    };
    req.onsuccess = () => resolve(keep(req.result));
    req.onerror = () => reject(req.error);
    // A window with an older version gives way by itself. One that is asleep may take a moment.
    req.onblocked = () => { setTimeout(() => reject(new Error('Storage is busy in another window')), 8000); };
  }).catch((e) => { connection = null; throw e; });
  return connection;
}

/** What public/theme.js asked for while the app itself was still being read: the open database, and everything in it. */
interface Early { db: IDBDatabase; rows?: unknown[][]; pack?: Note[] }
let early: Promise<Early | null> | null = (globalThis as { kharchlyEarly?: Promise<Early | null> }).kharchlyEarly ?? null;
const keep = (db: IDBDatabase): IDBDatabase => {
  db.onversionchange = () => { db.close(); connection = null; };
  db.onclose = () => { connection = null; };
  return db;
};

/** Runs one transaction. All of it is saved, or none of it is. */
async function run<T>(mode: IDBTransactionMode, stores: readonly (Store | typeof PACK)[], work: (tx: IDBTransaction) => Promise<T> | T): Promise<T> {
  const attempt = async () => {
    const db = await open();
    const tx = db.transaction([...stores], mode);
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

const fromRows = ([settings, categories, accounts, entries, recurring, goals, flows, people]: unknown[][]): Data | null => (!settings?.[0] ? null : {
  settings: upSettings(settings[0] as Settings), categories: (categories as Category[]).map(upCategory), accounts: (accounts as Account[]).map(upAccount),
  entries: (entries as Entry[]).map(upEntry), recurring: (recurring as Recurring[]).map(upRecurring), goals: goals as Goal[], flows: (flows as Flow[]).map(upFlow), people: people as Person[],
});
const readRows = (tx: IDBTransaction, stores: readonly Store[] = STORES) => Promise.all(stores.map((s) => ask<unknown[]>(tx.objectStore(s).getAll())));
/** The last change this window knows of. When storage has a later one, from another window, this window's list isn't complete. */
let known: string | undefined;
/** True after a read that found the packed copy. */
export let wasPacked = false;
function fromNotes(notes: Note[]): Entry[] | null {
  known = notes.find((n) => n.key === 'change')?.id;
  const list = unpack(notes.find((n) => n.key === 'entries')?.text);
  wasPacked = list !== null;
  return list;
}
/** With the packed copy where there is one, and record by record where there isn't. */
async function readAll(tx: IDBTransaction): Promise<Data | null> {
  const list = fromNotes(await ask<Note[]>(tx.objectStore(PACK).getAll()));
  if (!list) return fromRows(await readRows(tx));
  const rows = await readRows(tx, STORES.filter((s) => s !== 'entries')); rows.splice(STORES.indexOf('entries'), 0, list);
  return fromRows(rows);
}
/** Every change to the expenses goes through here first: the packed copy goes, and the change gets a number. */
async function changing(tx: IDBTransaction): Promise<void> {
  const store = tx.objectStore(PACK), last = (await ask<Note | undefined>(store.get('change')))?.id, id = `${Date.now()}-${Math.random()}`;
  store.clear(); store.put({ key: 'change', id });
  known = last === known ? id : 'behind';
}

function writeAll(tx: IDBTransaction, data: Data) {
  for (const s of STORES) tx.objectStore(s).clear();
  tx.objectStore('settings').put(data.settings);
  for (const s of ['categories', 'accounts', 'entries', 'recurring', 'goals', 'flows', 'people'] as const) for (const row of data[s]) tx.objectStore(s).put(row);
}

/** Everything, from what was asked for early if it's still there. */
async function readOnce(): Promise<Data | null> {
  const first = early; early = null;
  const got = first && await Promise.race([first, new Promise<null>((ok) => setTimeout(() => ok(null), 3000))]); // never waits for it for ever
  if (got) { connection ??= Promise.resolve(keep(got.db)); 
    if (got.rows) {
      known = got.pack?.find((n) => n.key === 'change')?.id;
      const { rows } = got, at = STORES.indexOf('entries');
      rows[at] ??= fromNotes(got.pack ?? []) as unknown[]; // without the records there is a packed copy
      if (rows[at]) return fromRows(rows);
    }
  }
  return run('readonly', ALL, readAll);
}
/** Loads everything, sets up a new phone, and adds any recurring expenses that have come due. */
export async function load(today: ISODate): Promise<{ data: Data; added: Entry[] }> {
  const data = await readOnce() ?? await run('readwrite', ALL, async (tx) => { // another window may have set the phone up meanwhile
    const there = await readAll(tx);
    if (there) return there;
    const fresh = emptyData(); await changing(tx); writeAll(tx, fresh); return fresh;
  });
  return catchUp(data.recurring, today).rules.length ? addDue(data, today) : { data, added: [] };
}
/** Reads the bills again and adds what is due in one transaction, so two open windows can never add a bill twice. */
export const addDue = (data: Data, today: ISODate): Promise<{ data: Data; added: Entry[] }> => run('readwrite', ['entries', 'recurring', PACK], async (tx) => {
  const rules = (await ask(tx.objectStore('recurring').getAll()) as Recurring[]).map(upRecurring);
  const due = catchUp(rules, today);
  if (due.entries.length) await changing(tx);
  for (const e of due.entries) tx.objectStore('entries').put(e);
  for (const r of due.rules) tx.objectStore('recurring').put(r);
  const changed = new Map(due.rules.map((r) => [r.id, r])), ids = new Set(due.entries.map((e) => e.id));
  return { data: { ...data, recurring: rules.map((r) => changed.get(r.id) ?? r), entries: ids.size ? [...data.entries.filter((e) => !ids.has(e.id)), ...due.entries] : data.entries }, added: due.entries };
});

export const write = (ops: Op[]): Promise<void> => run('readwrite', [...new Set([...ops.map((o) => o.store), ...(ops.some((o) => o.store === 'entries') ? [PACK] as const : [])])], async (tx) => {
  if (ops.some((o) => o.store === 'entries')) await changing(tx);
  for (const op of ops) 'put' in op ? tx.objectStore(op.store).put(op.put) : tx.objectStore(op.store).delete(op.del);
});
export const replaceAll = (data: Data): Promise<void> => run('readwrite', ALL, async (tx) => { await changing(tx); writeAll(tx, data); });
/** Keeps a packed copy of the expenses on this screen, unless storage has a change this window doesn't know of. */
export const writePack = (text: string): Promise<boolean> => run('readwrite', [PACK], async (tx) => {
  const store = tx.objectStore(PACK);
  if ((await ask<Note | undefined>(store.get('change')))?.id !== known) return false;
  store.put({ key: 'entries', text }); return true;
});
