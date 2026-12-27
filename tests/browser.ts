// Just enough of a browser for the store and the database to run in a test: IndexedDB, localStorage and a window.
type Row = Record<string, unknown>;
interface Stored { key: string; rows: Map<string, Row> }
const databases = new Map<string, { version: number; stores: Map<string, Stored> }>();
const later = (f: () => void) => setImmediate(f);
class Req { result: unknown; error: unknown = null; onsuccess?: () => void; onerror?: () => void; onupgradeneeded?: () => void; onblocked?: () => void; transaction?: { abort: () => void } }

/** One transaction at a time, in the order they were asked for. */
let line: Promise<void> = Promise.resolve();
function transaction(db: { stores: Map<string, Stored> }, names: string[], mode: string) {
  const jobs: (() => void)[] = []; const kept = new Map<string, Map<string, Row>>(); let over = false;
  const tx = {
    error: null as unknown, oncomplete: undefined as undefined | (() => void), onabort: undefined as undefined | (() => void), onerror: undefined as undefined | (() => void),
    abort() { over = true; for (const [n, rows] of kept) db.stores.get(n)!.rows = rows; later(() => tx.onabort?.()); },
    objectStore(name: string) {
      if (!names.includes(name)) throw new Error(`${name} isn't part of this transaction`);
      const ask = (work: (s: Stored) => unknown, writes = false) => { const r = new Req(); if (writes && mode !== 'readwrite') throw new Error('read only'); jobs.push(() => { const s = db.stores.get(name)!; if (writes && !kept.has(name)) kept.set(name, new Map(s.rows)); r.result = structuredClone(work(s)); r.onsuccess?.(); }); return r; };
      return {
        getAll: () => ask((s) => [...s.rows].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map((x) => x[1])), get: (k: string) => ask((s) => s.rows.get(k)),
        put: (row: Row) => { const copy = structuredClone(row); return ask((s) => { s.rows.set(copy[s.key] as string, copy); }, true); },
        delete: (k: string) => ask((s) => { s.rows.delete(k); }, true), clear: () => ask((s) => { s.rows = new Map(); }, true),
      };
    },
  };
  line = line.then(() => new Promise<void>((next) => {
    const step = () => { if (over) return next(); const job = jobs.shift(); if (job) { job(); later(step); } else { over = true; tx.oncomplete?.(); next(); } };
    later(step);
  }));
  return tx;
}
const connect = (name: string) => {
  const db = databases.get(name)!;
  return { get objectStoreNames() { return { contains: (n: string) => db.stores.has(n) }; }, createObjectStore: (n: string, { keyPath }: { keyPath: string }) => { db.stores.set(n, { key: keyPath, rows: new Map() }); }, transaction: (names: string[], mode = 'readonly') => transaction(db, names, mode), close() {} };
};
const store: Record<string, string> = {};
const hidden = (value: unknown) => ({ value, enumerable: false });
Object.defineProperties(store, { getItem: hidden((k: string) => (Object.hasOwn(store, k) ? store[k] : null)), setItem: hidden((k: string, v: string) => { store[k] = String(v); }), removeItem: hidden((k: string) => { delete store[k]; }) });
Object.assign(globalThis, {
  window: globalThis, localStorage: store, BroadcastChannel: undefined, matchMedia: () => ({ matches: false }),
  indexedDB: {
    open(name: string, version: number) { const r = new Req(); later(() => { const is = databases.get(name); const fresh = !is || is.version < version; if (!is) databases.set(name, { version, stores: new Map() }); r.result = connect(name); if (fresh) { databases.get(name)!.version = version; r.onupgradeneeded?.(); } r.onsuccess?.(); }); return r; },
    deleteDatabase(name: string) { const r = new Req(); later(() => { databases.delete(name); r.onsuccess?.(); }); return r; },
  },
});
/** Everything a phone still holds, as text. */
export const everything = (): string => JSON.stringify([...databases].map(([n, d]) => [n, [...d.stores].map(([s, x]) => [s, [...x.rows.values()].map((r) => ({ ...r, full: undefined }))])])) + JSON.stringify(store);
export const has = (name: string): boolean => databases.has(name);
