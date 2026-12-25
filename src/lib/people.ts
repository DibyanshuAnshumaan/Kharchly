import type { Paise } from './money.ts';
import type { Data, Entry, Flow, Share } from './types.ts';

type Moment = { date: string; time: string | null; createdAt: number };
const oldestFirst = (a: Moment, b: Moment) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : (a.time ?? '') !== (b.time ?? '') ? ((a.time ?? '') < (b.time ?? '') ? -1 : 1) : a.createdAt - b.createdAt);

/** How an expense is being split: who is in, and any amounts typed by hand. The rest is shared equally. */
export interface Split { me: boolean; people: { id: string; fixed: Paise | null }[] }
export const NO_SPLIT: Split = { me: true, people: [] };

/** What each friend owes, or null when the typed amounts don't fit the expense. Paise that don't divide stay with the person who paid. */
export function sharesFor(amount: Paise, { me, people }: Split): Share[] | null {
  const rest = amount - people.reduce((n, p) => n + (p.fixed ?? 0), 0);
  const equal = people.filter((p) => p.fixed === null).length;
  if (rest < 0) return null;
  const heads = equal + (me ? 1 : 0);
  const each = heads ? Math.floor(rest / heads) : 0;
  let over = me ? 0 : rest - each * heads; // nobody left to take the odd paise, so the first friends do
  if (equal > 0 && each === 0) return null;
  return people.map((p) => ({ personId: p.id, amount: p.fixed ?? each + (over-- > 0 ? 1 : 0) }));
}
/** The split that gives these shares, so an old expense opens the way it was made. */
export function splitOf(amount: Paise, shares: Share[]): Split {
  if (!shares.length) return NO_SPLIT;
  for (const me of [true, false]) {
    const split: Split = { me, people: shares.map((s) => ({ id: s.personId, fixed: null })) };
    const got = sharesFor(amount, split);
    if (got && got.every((g, i) => g.amount === shares[i]!.amount)) return split;
  }
  return { me: true, people: shares.map((s) => ({ id: s.personId, fixed: s.amount })) };
}

export interface Debt { entry: Entry; amount: Paise; left: Paise }
export interface Tab { owed: Paise; extra: Paise; debts: Debt[]; paid: Flow[] }
const none = (): Tab => ({ owed: 0, extra: 0, debts: [], paid: [] });

/** What every friend owes. Money paid back settles their oldest share first. */
export function tabs({ entries, flows }: Pick<Data, 'entries' | 'flows'>): Map<string, Tab> {
  const all = new Map<string, Tab>();
  const get = (id: string) => { const t = all.get(id) ?? none(); all.set(id, t); return t; };
  for (const entry of entries) for (const s of entry.shares) get(s.personId).debts.push({ entry, amount: s.amount, left: s.amount });
  for (const f of flows) if (f.personId) get(f.personId).paid.push(f);
  for (const t of all.values()) {
    t.debts.sort((a, b) => oldestFirst(a.entry, b.entry));
    let money = t.paid.reduce((n, f) => n + f.amount, 0);
    for (const d of t.debts) { const used = Math.min(money, d.left); d.left -= used; money -= used; }
    t.extra = money;
    t.owed = t.debts.reduce((n, d) => n + d.left, 0);
  }
  return all;
}

/** How much friends have paid back for each expense. */
export function paidBack(d: Pick<Data, 'entries' | 'flows'>): Map<string, Paise> {
  if (last && last.entries === d.entries && last.flows === d.flows) return last.back;
  const back = new Map<string, Paise>();
  if (d.flows.some((f) => f.personId)) {
    for (const t of tabs(d).values()) for (const { entry, amount, left } of t.debts) if (amount > left) back.set(entry.id, (back.get(entry.id) ?? 0) + amount - left);
  }
  const result = back.size ? d.entries.map((e) => (back.has(e.id) ? { ...e, amount: e.amount - back.get(e.id)! } : e)) : d.entries;
  last = { entries: d.entries, flows: d.flows, back, result };
  return back;
}
/**
 * Expenses at what they cost the person: the full amount, less what friends have paid back for it.
 * Budgets, limits and charts use these. Account balances use the full amount, because that is what left the account.
 */
export function costs(d: Pick<Data, 'entries' | 'flows'>): Entry[] { paidBack(d); return last!.result; }
let last: { entries: Entry[]; flows: Flow[]; back: Map<string, Paise>; result: Entry[] } | null = null;
