import { useSyncExternalStore } from 'react';
import { makeBackup, parseBackup } from './backup.ts';
import { withBudget } from './budget.ts';
import { monthOf, todayISO, type ISODate } from './dates.ts';
import * as db from './db.ts';
import { emptyData } from './defaults.ts';
import { formatINR, type Paise } from './money.ts';
import type { Account, Category, Data, Entry, Goal, GoalMove, Mode, Recurring, Settings } from './types.ts';
import { toast } from '../ui/Toast.tsx';

export interface State { status: 'loading' | 'ready' | 'failed'; today: ISODate; data: Data }

let state: State = { status: 'loading', today: todayISO(), data: emptyData() };
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => { state = { ...state, ...next }; for (const l of listeners) l(); };
export const getState = (): State => state;
export const useStore = (): State => useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, getState);
export const useData = (): Data => useStore().data;

export const newId = (): string => {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
};

// Another open window saved something: read it again.
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('kharchly');
if (channel) channel.onmessage = () => { void refresh(); };

// Everything that touches storage runs one after another, in the order it was asked for.
let queue: Promise<unknown> = Promise.resolve();
const inOrder = <T>(job: () => Promise<T>): Promise<T> => { const run = queue.then(job); queue = run.catch(() => {}); return run; };
/** Changes already on screen that storage hasn't confirmed yet. */
const pending = new Set<(d: Data) => Data>();

export async function refresh(): Promise<boolean> {
  try {
    const today = todayISO();
    const { data, added } = await inOrder(() => db.loadAndCatchUp(today));
    set({ status: 'ready', today, data: [...pending].reduce((d, change) => change(d), data) });
    if (added.length) {
      channel?.postMessage(1);
      const sum = added.reduce((n, e) => n + e.amount, 0);
      toast(added.length === 1 ? `Added ${added[0]!.note}, ${formatINR(sum)}` : `Added ${added.length} recurring expenses, ${formatINR(sum)}`);
    }
    return true;
  } catch (e) {
    console.error(e);
    if (state.status !== 'ready') set({ status: 'failed' });
    return false;
  }
}

let askedToKeep = false;
/** Updates the screen at once and saves behind it. If saving fails, the screen goes back to what is stored. */
async function commit(ops: db.Op[], change: (d: Data) => Data): Promise<boolean> {
  const before = state.data;
  pending.add(change);
  set({ data: change(before) });
  try { await inOrder(() => db.write(ops)); } catch (e) {
    console.error(e);
    pending.delete(change);
    if (!(await refresh())) set({ data: before });
    toast("Couldn't save that. Check that your iPhone has free storage, then try again.");
    return false;
  }
  pending.delete(change);
  channel?.postMessage(1);
  if (!askedToKeep) { askedToKeep = true; void navigator.storage?.persist?.().catch(() => {}); }
  return true;
}

type Table = 'categories' | 'accounts' | 'entries' | 'recurring' | 'goals';
const upsert = <T extends { id: string }>(rows: T[], row: T): T[] =>
  rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? row : r)) : [...rows, row];
const putRow = <T extends { id: string }>(store: Table, row: T) =>
  commit([{ store, put: row }], (d) => ({ ...d, [store]: upsert(d[store] as { id: string }[], row) }));
const delRow = (store: Table, id: string) =>
  commit([{ store, del: id }], (d) => ({ ...d, [store]: (d[store] as { id: string }[]).filter((r) => r.id !== id) }));

export function patchSettings(patch: Partial<Settings>): Promise<boolean> {
  const next = { ...state.data.settings, ...patch };
  return commit([{ store: 'settings', put: next }], (d) => ({ ...d, settings: next }));
}
export const setBudget = (amount: Paise): Promise<boolean> =>
  patchSettings({ budgets: withBudget(state.data.settings.budgets, monthOf(state.today), amount) });

// ----- expenses -----
export type EntryDraft = { amount: Paise; categoryId: string; note: string; mode: Mode; accountId: string | null; date: ISODate; time: string | null };
/** A new expense also becomes the starting point for the next one: same payment mode, same account. */
export function addEntry(draft: EntryDraft): Promise<boolean> {
  const entry: Entry = { ...draft, id: newId(), createdAt: Date.now(), recurringId: null };
  const s = state.data.settings;
  const settings: Settings = { ...s, lastMode: draft.mode, lastAccount: draft.mode === 'cash' ? s.lastAccount : { ...s.lastAccount, [draft.mode]: draft.accountId } };
  return commit([{ store: 'entries', put: entry }, { store: 'settings', put: settings }], (d) => ({ ...d, entries: [...d.entries, entry], settings }));
}
export const saveEntry = (entry: Entry): Promise<boolean> => putRow('entries', entry);
export async function deleteEntry(entry: Entry): Promise<void> {
  if (await delRow('entries', entry.id)) toast('Expense deleted', { label: 'Undo', run: () => { void putRow('entries', entry); } });
}

// ----- categories and accounts -----
const nextOrder = (rows: { order: number }[]) => rows.reduce((n, r) => Math.max(n, r.order + 1), 0);
export async function addCategory(c: Pick<Category, 'name' | 'icon' | 'color'>): Promise<Category | null> {
  const row: Category = { ...c, id: newId(), order: nextOrder(state.data.categories), archived: false };
  return (await putRow('categories', row)) ? row : null;
}
export const saveCategory = (c: Category): Promise<boolean> => putRow('categories', c);
export async function addAccount(name: string): Promise<Account | null> {
  const row: Account = { id: newId(), name, order: nextOrder(state.data.accounts), archived: false };
  return (await putRow('accounts', row)) ? row : null;
}
export const saveAccount = (a: Account): Promise<boolean> => putRow('accounts', a);

const used = (key: 'categoryId' | 'accountId', id: string) =>
  state.data.entries.some((e) => e[key] === id) || state.data.recurring.some((r) => r[key] === id);
/** Something still used by an expense is hidden rather than erased, so old expenses keep their label. */
export const removeCategory = (c: Category): Promise<boolean> => (used('categoryId', c.id) ? putRow('categories', { ...c, archived: true }) : delRow('categories', c.id));
export const removeAccount = (a: Account): Promise<boolean> => (used('accountId', a.id) ? putRow('accounts', { ...a, archived: true }) : delRow('accounts', a.id));

// ----- recurring -----
export async function saveRecurring(rule: Recurring): Promise<boolean> {
  const ok = await putRow('recurring', rule);
  if (ok) await refresh();
  return ok;
}
export const deleteRecurring = (id: string): Promise<boolean> => delRow('recurring', id);

// ----- goals -----
export const saveGoal = (g: Goal): Promise<boolean> => putRow('goals', g);
export const deleteGoal = (id: string): Promise<boolean> => delRow('goals', id);
export const savedIn = (g: Goal): Paise => g.moves.reduce((n, m) => n + m.amount, 0);
export const newMove = (amount: Paise): GoalMove => ({ id: newId(), amount, date: state.today, createdAt: Date.now() });

// ----- backup -----
/** Opens the share sheet on iPhone (choose Save to Files). Elsewhere it downloads the file. */
export async function exportBackup(): Promise<void> {
  const name = `Kharchly backup ${state.today}.json`;
  const at = Date.now();
  const text = makeBackup({ ...state.data, settings: { ...state.data.settings, lastBackupAt: at } });
  const file = new File([text], name, { type: 'application/json' });
  const phone = matchMedia('(pointer: coarse)').matches;
  if (phone && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) {
      if ((e as DOMException).name === 'AbortError') return; // closed without saving
      download(file, name);
    }
  } else download(file, name);
  await patchSettings({ lastBackupAt: at });
}
function download(file: File, name: string) {
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
export { parseBackup };
export async function restore(data: Data): Promise<boolean> {
  try { await inOrder(() => db.replaceAll(data)); } catch (e) { console.error(e); return false; }
  channel?.postMessage(1);
  await refresh();
  return true;
}
