// Answers worked out once and kept until the expenses change. A change always makes a new list, so a list that is
// the same one as before has the same answers. A phone with years of expenses then only works through them once per change.
import { monthOf, type MonthKey } from './dates.ts';
import { newestFirst } from './entries.ts';
import type { Data, Entry } from './types.ts';

/** Remembers the answer for each list. Lists nobody uses any more are forgotten by themselves. */
export function once<K extends object, V>(work: (key: K) => V): (key: K) => V {
  const known = new WeakMap<K, V>();
  return (key) => { let v = known.get(key); if (v === undefined) known.set(key, v = work(key)); return v; };
}

const NONE: Entry[] = [];
const months = once((entries: Entry[]) => {
  const out = new Map<MonthKey, Entry[]>();
  for (const e of entries) { const m = monthOf(e.date), list = out.get(m); if (list) list.push(e); else out.set(m, [e]); }
  return out;
});
/** The expenses of one month. The same list each time, until something changes. */
export const inMonth = (entries: Entry[], month: MonthKey): Entry[] => months(entries).get(month) ?? NONE;
const earliest = once((entries: Entry[]) => ({ month: entries.reduce((m, e) => (e.date < m ? e.date : m), '9999-12-31').slice(0, 7) }));
/** The month of the oldest expense, or `now` when nothing is older. */
export const firstMonth = (entries: Entry[], now: MonthKey): MonthKey => { const { month } = earliest(entries); return month < now ? month : now; };
/** Latest first, kept too: sorting is the slow part of a long month. */
export const latest = once(newestFirst);

const paid = once((entries: Entry[]) => {
  const out = new Map<string, Entry[]>();
  for (const e of entries) if (e.recurringId) { const list = out.get(e.recurringId); if (list) list.push(e); else out.set(e.recurringId, [e]); }
  return out;
});
/** The payments of one recurring expense, among thousands that aren't. */
export const paymentsOf = (entries: Entry[], ruleId: string): Entry[] => paid(entries).get(ruleId) ?? NONE;
/** Every expense that belongs to any recurring one. */
export const allPayments = once((entries: Entry[]) => entries.filter((e) => e.recurringId));

const byId = once((rows: { id: string }[]) => new Map(rows.map((r) => [r.id, r])));
export const find = <T extends { id: string }>(rows: T[], id: string | null): T | undefined => (id === null ? undefined : (byId(rows) as Map<string, T>).get(id));

/** An answer that depends on several lists at once, such as an account's balance. Kept while every one of them is the same. */
export function whole<V>(work: (key: string, d: Data) => V): (key: string, d: Data) => V {
  const known = new WeakMap<Entry[], { flows: unknown; accounts: unknown; cash: unknown; answers: Map<string, V> }>();
  return (key, d) => {
    let k = known.get(d.entries);
    const cash = d.settings.cashOpening;
    if (!k || k.flows !== d.flows || k.accounts !== d.accounts || k.cash !== cash) known.set(d.entries, k = { flows: d.flows, accounts: d.accounts, cash, answers: new Map() });
    if (!k.answers.has(key)) k.answers.set(key, work(key, d));
    return k.answers.get(key)!;
  };
}
