import { useSyncExternalStore } from 'react';
import { makeBackup, parseBackup } from './backup.ts';
import { happenedAfter, openingOf, paidFrom } from './balance.ts';
import { nextOpen, planExpense, skip, unpay, type Draft } from './bills.ts';
import { budgetFor, limitToMention, withBudget, type Limit } from './budget.ts';
import { clockTime, monthName, monthOf, nearDate, shiftMonth, showTimesIn, todayISO, type ISODate, type MonthKey } from './dates.ts';
import { DEVICE } from './device.ts';
import * as db from './db.ts';
import { emptyData } from './defaults.ts';
import { catchUp } from './recurring.ts';
import { tabs } from './people.ts';
import { everyday } from './trips.ts';
import { SHELF } from './shared.ts';
import { fundTarget } from './leftover.ts';
import { formatINR, type Paise } from './money.ts';
import { pack, WORTH_PACKING } from './pack.ts';
import { bringReceipts, changeReceipts, eraseReceipts, handOver, hideReceipts, receiptsOf, type Change } from './receipts.ts';
import type { Span } from './excel.ts';
import { CASH, type Account, type AccountKind, type CardInfo, type Category, type Cloud, type Data, type Entry, type Flow, type Goal, type GoalMove, type Leftover, type Opening, type Person, type Place, type Recurring, type Settings, type Trip } from './types.ts';
import { toast } from '../ui/Toast.tsx';

export interface State { status: 'loading' | 'ready' | 'failed'; today: ISODate; data: Data }

let state: State = { status: 'loading', today: todayISO(), data: emptyData() };
const listeners = new Set<() => void>();
const tell = () => { for (const l of listeners) l(); };
/** `soon` draws the change one picture later, so the button that was tapped answers first. */
const set = (next: Partial<State>, soon = false) => { state = { ...state, ...next }; showTimesIn(state.data.settings.clock); if (soon) void nextPicture().then(tell); else tell(); };
/** Resolves once the screen has shown what has been done so far. */
const nextPicture = (): Promise<void> => new Promise((ok) => {
  if (typeof requestAnimationFrame === 'undefined' || document.visibilityState === 'hidden') { setTimeout(ok, 0); return; }
  const wait = setTimeout(ok, 120); requestAnimationFrame(() => setTimeout(() => { clearTimeout(wait); ok(); }, 0));
});
export const getState = (): State => state;
export const onChange = (cb: () => void): (() => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
export const useStore = (): State => useSyncExternalStore(onChange, getState);
export const useData = (): Data => usePick((s) => s.data);
/** One part of the data. Draws again only when that part changes. */
export const usePick = <T,>(pick: (s: State) => T): T => useSyncExternalStore(onChange, () => pick(state));

export const newId = (): string => {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
};

// Another open window saved something: read it again. Every save also leaves a new mark where all windows can see it,
// so one that was asleep notices when it wakes, and one that missed nothing has nothing to read.
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('kharchly');
if (channel) channel.onmessage = () => { void refresh(); };
const MARK = 'kharchly-mark';
const readMark = (): string | null => { try { return localStorage.getItem(MARK); } catch { return null; } };
let mark: string | null = null;
const leaveMark = () => { mark = newId(); try { localStorage.setItem(MARK, mark); } catch { mark = null; } };
function saved() { leaveMark(); channel?.postMessage(1); }
/** The mark that was there when public/theme.js read the data, for the first time it's used. */
let early = (globalThis as { kharchlyMark?: string | null }).kharchlyMark;
/** For when the app comes back to the front. Most of the time nothing has changed, and years of expenses aren't read again. */
export async function comeBack(): Promise<void> {
  if (state.status === 'ready' && mark !== null && readMark() === mark && todayISO() === state.today) return;
  await refresh();
}

// Everything that touches storage runs one after another, in the order it was asked for.
let queue: Promise<unknown> = Promise.resolve();
const inOrder = <T>(job: () => Promise<T>): Promise<T> => { const run = queue.then(job); queue = run.catch(() => {}); return run; };
/** Changes already on screen that storage hasn't confirmed yet. */
const pending = new Set<(d: Data) => Data>();

export async function refresh(): Promise<boolean> {
  try {
    const today = todayISO();
    const { data, added } = await inOrder(async () => { const seen = early === undefined ? readMark() : early; early = undefined; const got = await db.load(today); mark = seen; return got; });
    if (added.length) saved(); else if (mark === null) leaveMark();
    if (db.wasPacked && !added.length && !pending.size) packed = data.entries;
    set({ status: 'ready', today, data: [...pending].reduce((d, change) => change(d), data) });
    if (added.length) {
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

type Rows = { id: string }[];
/** The same change that storage gets, made to the data on screen. */
const apply = (ops: db.Op[]) => (d: Data): Data => {
  const next = { ...d };
  for (const op of ops) {
    if (op.store === 'settings') { if ('put' in op) next.settings = op.put as Settings; continue; }
    const rows = next[op.store] as Rows;
    let changed: Rows;
    if ('put' in op) {
      const row = op.put as { id: string };
      changed = rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? row : r)) : [...rows, row];
    } else changed = rows.filter((r) => r.id !== op.del);
    (next as Record<string, unknown>)[op.store] = changed;
  }
  return next;
};

/** The list that the packed copy in storage was made from. */
let packed: Entry[] | null = null;
/** Writes the packed copy, so the next start is quick. For idle moments. */
export async function packNow(): Promise<void> {
  const { entries } = state.data;
  if (state.status !== 'ready' || packed === entries || entries.length < WORTH_PACKING) return;
  await inOrder(async () => {
    if (state.data.entries !== entries || pending.size) return; // changed while waiting: the next quiet moment does it
    const text = pack(entries);
    if (text === null || await db.writePack(text)) packed = entries;
  }).catch(() => {});
}

let askedToKeep = false;
/** Updates the screen at once and saves behind it. If saving fails, the screen goes back to what is stored. */
async function commit(ops: db.Op[], soon = false): Promise<boolean> {
  const before = state.data;
  const change = apply(ops);
  pending.add(change);
  set({ data: change(before) }, soon);
  try { await inOrder(() => db.write(ops)); } catch (e) {
    console.error(e);
    pending.delete(change);
    if (!(await refresh())) set({ data: before });
    toast(`Couldn't save that. Check that your ${DEVICE} has free storage, then try again.`);
    return false;
  }
  pending.delete(change);
  saved();
  if (!askedToKeep) { askedToKeep = true; setTimeout(() => void navigator.storage?.persist?.().catch(() => {}), 3000); }
  return true;
}

type Table = Exclude<db.Store, 'settings'>;
const putRow = (store: Table, row: db.Row) => commit([{ store, put: row }]);
const delRow = (store: Table, id: string) => commit([{ store, del: id }]);

export function patchSettings(patch: Partial<Settings>): Promise<boolean> {
  return commit([{ store: 'settings', put: { ...state.data.settings, ...patch } }]);
}
export const setBudget = (amount: Paise): Promise<boolean> =>
  patchSettings({ budgets: withBudget(state.data.settings.budgets, monthOf(state.today), amount) });

// ----- expenses -----
const limitText = ({ category, limit, left }: Limit) =>
  left < 0 ? `${category.name} is ${formatINR(-left)} over its ${formatINR(limit)} limit.` : `${category.name} has ${formatINR(left)} left of its ${formatINR(limit)} limit.`;

/**
 * Saves a new or changed expense, together with the recurring expense it pays, if any.
 * A new one also becomes the starting point for the next: same payment mode, same account.
 * `quick` is for one saved with a single tap: it offers to take it back, and the next expense starts as before.
 * `pictures` is what was done to its receipts.
 */
export async function saveExpense(draft: Draft, old: Entry | null, ruleId: string | null, newPeople: Person[] = [], quick = false, pictures: Change | null = null): Promise<void> {
  const before = state.data;
  const plan = planExpense(draft, old, ruleId, before, { id: newId(), createdAt: Date.now() });
  const ops: db.Op[] = [{ store: 'entries', put: plan.entry }, ...plan.rules.map((put): db.Op => ({ store: 'recurring', put })), ...plan.drop.map((del): db.Op => ({ store: 'entries', del })), ...newPeople.map((put): db.Op => ({ store: 'people', put }))];
  if (!old && !draft.paidBy && !quick) {
    const s = before.settings;
    ops.push({ store: 'settings', put: { ...s, lastMode: draft.mode, lastAccount: draft.mode === 'cash' ? s.lastAccount : { ...s.lastAccount, [draft.mode]: draft.accountId } } });
  }
  // Kharchly had added these by itself, and this expense takes their place. Their receipts move over, and Undo brings both back.
  const replaced = before.entries.filter((e) => plan.drop.includes(e.id)).map((entry) => ({ entry, receipts: receiptsOf(entry.id).map((r) => r.id) }));
  const saving = commit(ops, true), after = state.data;
  void saving.then((ok) => (ok ? keepReceipts(plan.entry.id, pictures, replaced.map((r) => r.entry.id)) : undefined));

  await nextPicture(); // the sheet starts to close before anything is worked out
  const month = monthOf(state.today);
  const limit = monthOf(draft.date) === month ? limitToMention(before.categories, draft.categoryId, everyday(before), everyday(after), month) : null;
  const rule = plan.entry.link && plan.entry.link.ruleId !== old?.link?.ruleId ? plan.rules.find((r) => r.id === ruleId) : undefined;
  // An amount entered later already holds this expense, so the account doesn't move. Say so, or it looks broken.
  const place = paidFrom(plan.entry), opening = place === null ? null : openingOf(place, after);
  const moved = !old || paidFrom(old) !== place || old.date !== draft.date || old.time !== draft.time;
  const skipped = opening && moved && !happenedAfter(plan.entry, opening) ? (place === CASH ? 'Cash' : before.accounts.find((a) => a.id === place)?.name) : undefined;
  const text = [
    old || (quick && rule) ? '' : `Added ${quick ? `${draft.note}, ` : ''}${formatINR(draft.amount)}.`,
    rule ? `${rule.name} is marked paid, next due ${nearDate(nextOpen(rule), state.today)}.` : '', skipped ? `${skipped} stays as it is, because you entered its amount after this.` : '', limit ? limitText(limit) : '',
  ].filter(Boolean).join(' ');
  const raised = rule && rule.amount !== draft.amount;
  if (text) toast(!rule && !limit && !skipped ? text.slice(0, -1) : text, quick ? { label: 'Undo', run: () => void takeBack(plan.entry, replaced) } : raised ? { label: `Set bill to ${formatINR(draft.amount)}`, run: () => { const r = findRule(rule.id); if (r) void saveRecurring({ ...r, amount: draft.amount }); } } : undefined);
  if ((await saving) && plan.rules.length) await catchUpNow(); // a recharge logged for an old date may already be due again
}
async function keepReceipts(id: string, pictures: Change | null, from: string[]): Promise<void> {
  try {
    if (pictures) await changeReceipts(id, pictures);
    for (const other of from) await handOver(other, id);
  } catch (e) { console.error(e); toast(`The expense is saved, but its picture isn't. Check that your ${DEVICE} has free storage, then add it again.`); }
}
/** Undoes a one-tap expense: it goes, its bill is due again, and an automatic expense it replaced comes back. */
async function takeBack(entry: Entry, replaced: { entry: Entry; receipts: string[] }[]): Promise<void> {
  const rule = entry.link ? findRule(entry.link.ruleId) : undefined;
  const ops: db.Op[] = [{ store: 'entries', del: entry.id }, ...replaced.map((r): db.Op => ({ store: 'entries', put: r.entry }))];
  if (rule) { const back = unpay(rule, entry.link!); if (back !== rule) ops.push({ store: 'recurring', put: back }); }
  if (!(await commit(ops))) return;
  for (const r of replaced) if (r.receipts.length) await handOver(entry.id, r.entry.id, r.receipts);
  toast('Not added');
}
/** Adds what has come due by now. Only the bills are read again, and only when one of them is waiting. */
async function catchUpNow(): Promise<void> {
  if (catchUp(state.data.recurring, state.today).rules.length) await refresh();
}
const findRule = (id: string) => state.data.recurring.find((r) => r.id === id);

/** Chooses the card for credit card expenses that were saved without one. */
export async function putOnCard(entries: Entry[], card: Account): Promise<void> {
  const put = (list: Entry[]) => commit(list.map((e): db.Op => ({ store: 'entries', put: e })));
  if (await put(entries.map((e) => ({ ...e, accountId: card.id })))) toast(`Added to ${card.name}`, { label: 'Undo', run: () => void put(entries) });
}

/** Deleting the payment for a recurring expense makes that expense due again. */
export async function deleteEntry(entry: Entry): Promise<void> {
  const rule = entry.link ? findRule(entry.link.ruleId) : undefined;
  const reverted = rule && entry.link ? unpay(rule, entry.link) : undefined;
  const ops: db.Op[] = [{ store: 'entries', del: entry.id }];
  if (reverted && reverted !== rule) ops.push({ store: 'recurring', put: reverted });
  const undo = () => {
    const back: db.Op[] = [{ store: 'entries', put: entry }];
    const now = rule && findRule(rule.id);
    if (now && reverted !== rule) {
      back.push({ store: 'recurring', put: { ...now, start: rule.start, processedThrough: rule.processedThrough } });
      back.push({ store: 'entries', del: `bill:${rule.id}:${entry.link!.due}` }); // in case it was added again meanwhile
    }
    void commit(back).then((ok) => { if (ok && had) void bringReceipts(entry.id); });
  };
  const had = receiptsOf(entry.id).length > 0;
  if (!(await commit(ops))) return;
  if (had) await hideReceipts(entry.id);
  toast(reverted && reverted !== rule ? `Expense deleted. ${reverted.name} is due ${nearDate(nextOpen(reverted), state.today)} again` : 'Expense deleted', { label: 'Undo', run: undo });
}

// ----- friends -----
export const savePerson = (p: Person): Promise<boolean> => putRow('people', p);
/** Someone in an old expense is hidden rather than erased, so the expense keeps their name. */
export const removePerson = (p: Person): Promise<boolean> =>
  state.data.entries.some((e) => e.paidBy === p.id || e.shares.some((s) => s.personId === p.id)) || state.data.flows.some((f) => f.personId === p.id) ? putRow('people', { ...p, archived: true }) : delRow('people', p.id);
/** Above zero they owe you, below zero you owe them. */
export const standingWith = (id: string): Paise => tabs(state.data).get(id)?.net ?? 0;

// ----- money in, and moves between accounts -----
export type FlowDraft = Omit<Flow, 'id' | 'createdAt'>;
export const saveFlow = (draft: FlowDraft, old: Flow | null): Promise<boolean> => putRow('flows', { ...draft, id: old?.id ?? newId(), createdAt: old?.createdAt ?? Date.now() });
export async function deleteFlow(flow: Flow): Promise<void> {
  if (await delRow('flows', flow.id)) toast('Deleted', { label: 'Undo', run: () => { void putRow('flows', flow); } });
}
const openingNow = (amount: Paise, now = new Date()): Opening => ({ amount, date: todayISO(now), time: clockTime(now), setAt: now.getTime() });
/** Sets what a place holds right now, or null to stop keeping count. */
export function setBalance(place: Place, balance: Paise | null): Promise<boolean> {
  const opening = balance === null ? null : openingNow(balance);
  if (place === CASH) return patchSettings({ cashOpening: opening });
  const account = state.data.accounts.find((a) => a.id === place);
  return account ? saveAccount({ ...account, opening }) : Promise.resolve(false);
}

// ----- categories and accounts -----
const nextOrder = (rows: { order: number }[]) => rows.reduce((n, r) => Math.max(n, r.order + 1), 0);
export async function addCategory(c: Pick<Category, 'name' | 'icon' | 'color' | 'limits'>): Promise<Category | null> {
  const row: Category = { ...c, id: newId(), order: nextOrder(state.data.categories), archived: false };
  return (await putRow('categories', row)) ? row : null;
}
export const saveCategory = (c: Category): Promise<boolean> => putRow('categories', c);
export async function addAccount(name: string, kind: AccountKind, balance: Paise | null, card: CardInfo | null): Promise<Account | null> {
  const row: Account = { id: newId(), name, kind, order: nextOrder(state.data.accounts), archived: false, opening: balance === null ? null : openingNow(balance), card };
  return (await putRow('accounts', row)) ? row : null;
}
/** Changes a name or type. Moving between bank account and credit card starts the balance afresh, because one counts what's held and the other what's owed. */
export const editAccount = (a: Account, name: string, kind: AccountKind | null, balance: Paise | null, card: CardInfo | null): Promise<boolean> =>
  saveAccount({ ...a, name, kind, card, opening: (a.kind === 'credit') === (kind === 'credit') ? a.opening : balance === null ? null : openingNow(balance) });
export const saveAccount = (a: Account): Promise<boolean> => putRow('accounts', a);

const used = (key: 'categoryId' | 'accountId', id: string) =>
  state.data.entries.some((e) => e[key] === id) || state.data.recurring.some((r) => r[key] === id) || state.data.flows.some((f) => f.from === id || f.to === id);
/** Something still used by an expense is hidden rather than erased, so old expenses keep their label. */
export const removeCategory = (c: Category): Promise<boolean> => (used('categoryId', c.id) ? putRow('categories', { ...c, archived: true }) : delRow('categories', c.id));
export const removeAccount = (a: Account): Promise<boolean> => (used('accountId', a.id) ? putRow('accounts', { ...a, archived: true }) : delRow('accounts', a.id));

// ----- recurring -----
export async function saveRecurring(rule: Recurring): Promise<boolean> {
  const ok = await putRow('recurring', rule);
  if (ok) await catchUpNow();
  return ok;
}
/** Leaves out the next due date. */
export async function skipOnce(rule: Recurring): Promise<void> {
  const after = skip(rule);
  if (!(await putRow('recurring', after))) return;
  toast(`Skipped ${nearDate(nextOpen(rule), state.today)}. ${rule.name} is next due ${nearDate(nextOpen(after), state.today)}`, { label: 'Undo', run: () => { void putRow('recurring', rule).then(() => catchUpNow()); } });
}
export const deleteRecurring = (id: string): Promise<boolean> => delRow('recurring', id);

// ----- trips -----
const putTrips = (trips: Trip[]): db.Op => ({ store: 'settings', put: { ...state.data.settings, trips } });
export const saveTrip = (t: Trip): Promise<boolean> => { const { trips } = state.data.settings; return commit([putTrips(trips.some((x) => x.id === t.id) ? trips.map((x) => (x.id === t.id ? t : x)) : [...trips, t])]); };
const without = ({ tripId: _, ...e }: Entry): Entry => e;
/** Its expenses stay, and count like any others again. */
export async function deleteTrip(t: Trip): Promise<boolean> {
  const mine = state.data.entries.filter((e) => e.tripId === t.id);
  const ok = await commit([putTrips(state.data.settings.trips.filter((x) => x.id !== t.id)), ...mine.map((e): db.Op => ({ store: 'entries', put: without(e) }))]);
  // Back come the trip and its expenses, as they are by then, unless one was deleted or joined another trip meanwhile.
  if (ok) toast('Trip deleted', { label: 'Undo', run: () => {
    const ids = new Set(mine.map((e) => e.id));
    void commit([putTrips([...state.data.settings.trips.filter((x) => x.id !== t.id), t]), ...state.data.entries.filter((e) => ids.has(e.id) && !e.tripId).map((e): db.Op => ({ store: 'entries', put: { ...e, tripId: t.id } }))]);
  } });
  return ok;
}
export async function putInTrip(entries: Entry[], t: Trip): Promise<void> {
  const put = (list: Entry[]) => commit(list.map((e): db.Op => ({ store: 'entries', put: e })));
  if (await put(entries.map((e) => ({ ...e, tripId: t.id })))) toast(`Added ${entries.length} ${entries.length === 1 ? 'expense' : 'expenses'} to ${t.name}`, { label: 'Undo', run: () => void put(entries) });
}

// ----- leftover budget -----
const chose = (month: MonthKey, to: Leftover['to']): Leftover[] => [...state.data.settings.leftovers.filter((l) => l.month !== month), { month, to }];
export async function decideLeftover(month: MonthKey, to: Exclude<Leftover['to'], 'fund'>): Promise<void> {
  if (await patchSettings({ leftovers: chose(month, to) })) toast(to === 'next' ? `Added to ${monthName(shiftMonth(month, 1))}'s budget` : 'Left as it is', { label: 'Undo', run: () => void forgetLeftover(month) });
}
export const forgetLeftover = (month: MonthKey): Promise<boolean> => patchSettings({ leftovers: state.data.settings.leftovers.filter((l) => l.month !== month) });
export const fundOf = (d: Data): Goal | undefined => d.goals.find((g) => g.id === d.settings.fundId);
/** Notes the amount in the Emergency Fund, and makes that goal first if it isn't there. No money moves: only the person can do that. */
export async function addToFund(amount: Paise, month: MonthKey | null): Promise<void> {
  const before = state.data, old = fundOf(before);
  const base: Goal = old ?? { id: newId(), name: 'Emergency Fund', target: fundTarget(budgetFor(before.settings.budgets, monthOf(state.today)), amount), icon: 'shield', color: 'green', createdAt: Date.now(), moves: [] };
  const move = newMove(amount), goal = { ...base, moves: [...base.moves, move] };
  if (!(await commit([{ store: 'goals', put: goal }, { store: 'settings', put: { ...before.settings, fundId: goal.id, ...(month ? { leftovers: chose(month, 'fund') } : {}) } }]))) return;
  toast(`Noted in ${goal.name}. Now transfer ${formatINR(amount)} yourself.`, { label: 'Undo', run: () => {
    const now = state.data.goals.find((g) => g.id === goal.id), moves = now?.moves.filter((m) => m.id !== move.id) ?? [];
    const ops: db.Op[] = !now ? [] : !old && !moves.length ? [{ store: 'goals', del: goal.id }] : [{ store: 'goals', put: { ...now, moves } }];
    const s = state.data.settings;
    void commit([...ops, { store: 'settings', put: { ...s, fundId: old || moves.length ? goal.id : null, ...(month ? { leftovers: s.leftovers.filter((l) => l.month !== month) } : {}) } }]);
  } });
}

// ----- goals -----
export const saveGoal = (g: Goal): Promise<boolean> => putRow('goals', g);
export const deleteGoal = (id: string): Promise<boolean> => delRow('goals', id);
export const savedIn = (g: Goal): Paise => g.moves.reduce((n, m) => n + m.amount, 0);
export const newMove = (amount: Paise): GoalMove => ({ id: newId(), amount, date: state.today, createdAt: Date.now() });

// ----- backup -----
/** Opens the share sheet where it takes files, such as on iPhone (choose Save to Files). Elsewhere it downloads the file. */
export async function exportBackup(): Promise<void> {
  const name = `Kharchly backup ${state.today}.json`;
  const at = Date.now();
  const text = makeBackup({ ...state.data, settings: { ...state.data.settings, lastBackupAt: at } });
  if (await hand(new File([text], name, { type: 'application/json' }))) await patchSettings({ lastBackupAt: at });
}
/** Every expense and money movement of a month or a year, as an Excel file. */
export const exportExcel = async (span: Span): Promise<boolean> => {
  const { workbook } = await import('./excel.ts');
  return hand(new File([workbook(state.data, span)], `Kharchly ${span}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
};
/** Gives a file to the person. False when they closed the share sheet without choosing anything. */
export async function hand(file: File): Promise<boolean> {
  const phone = matchMedia('(pointer: coarse)').matches;
  if (phone && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) {
      if ((e as DOMException).name === 'AbortError') return false;
    }
  }
  download(file, file.name);
  return true;
}
function download(file: File, name: string) {
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
export { parseBackup };
/** Replaces everything except the lock, what suits this phone, and Cloud Backup, which stay as they are on this phone unless `cloud` is given. */
export async function restore(data: Data, cloud: Cloud | null = state.data.settings.cloud): Promise<boolean> {
  const kept: Data = { ...data, settings: { ...data.settings, lock: state.data.settings.lock, phone: state.data.settings.phone, cloud } };
  try { await inOrder(() => db.replaceAll(kept)); } catch (e) { console.error(e); return false; }
  saved();
  await refresh();
  return true;
}
/** For someone who can't get past the lock: deletes everything, the lock and the receipts included. */
export async function eraseAll(): Promise<void> {
  await inOrder(() => db.replaceAll(emptyData()));
  await eraseReceipts();
  try { await caches.delete(SHELF); } catch { /* nothing was shared to the app */ }
  try { for (const key of Object.keys(localStorage)) if (key.startsWith('kharchly-')) localStorage.removeItem(key); } catch { /* storage is off, so nothing is there */ }
  saved();
}
