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

/** One share of one expense, and how much of it is still open. */
export interface Debt { entry: Entry; amount: Paise; left: Paise }
export interface Tab {
  /** One amount for everything between the two: above zero they owe you, below zero you owe them. */
  net: Paise;
  /** Their shares of what you paid, and yours of what they paid. */
  theirs: Debt[]; yours: Debt[];
  /** Money that has changed hands, either way. */
  paid: Flow[];
}

const settle = (debts: Debt[], money: Paise) => {
  debts.sort((a, b) => oldestFirst(a.entry, b.entry));
  for (const d of debts) { const used = Math.min(Math.max(0, money), d.left); d.left -= used; money -= used; }
};
/**
 * Where you stand with every friend. What one side pays, or has already covered for the other, settles
 * the other side's oldest share first.
 */
export function tabs(d: Pick<Data, 'entries' | 'flows'>): Map<string, Tab> {
  if (!known || known.entries !== d.entries || known.flows !== d.flows) known = { entries: d.entries, flows: d.flows, tabs: work(d) };
  return known.tabs;
}
let known: { entries: Entry[]; flows: Flow[]; tabs: Map<string, Tab> } | null = null;
function work({ entries, flows }: Pick<Data, 'entries' | 'flows'>): Map<string, Tab> {
  const all = new Map<string, Tab>();
  const get = (id: string) => { const t = all.get(id) ?? { net: 0, theirs: [], yours: [], paid: [] }; all.set(id, t); return t; };
  for (const entry of entries) {
    if (entry.paidBy) get(entry.paidBy).yours.push({ entry, amount: entry.amount, left: entry.amount });
    for (const s of entry.shares) get(s.personId).theirs.push({ entry, amount: s.amount, left: s.amount });
  }
  for (const f of flows) if (f.personId) get(f.personId).paid.push(f);
  const sum = (debts: Debt[]) => debts.reduce((n, d) => n + d.amount, 0);
  for (const t of all.values()) {
    const got = t.paid.reduce((n, f) => n + (f.to === null ? -f.amount : f.amount), 0); // from them, less what went to them
    const owedToYou = sum(t.theirs), owedToThem = sum(t.yours);
    t.net = owedToYou - owedToThem - got;
    settle(t.theirs, owedToThem + got);
    settle(t.yours, owedToYou - got);
  }
  return all;
}

/** How much of each expense friends have paid back, in money or by paying for something else. */
export const paidBack = (d: Pick<Data, 'entries' | 'flows'>): Map<string, Paise> => after(d).back;
function after(d: Pick<Data, 'entries' | 'flows'>): { flows: Flow[]; back: Map<string, Paise>; result: Entry[] } {
  const seen = kept.get(d.entries);
  if (seen && seen.flows === d.flows) return seen;
  const back = new Map<string, Paise>();
  if (d.flows.some((f) => f.personId) || d.entries.some((e) => e.paidBy)) {
    for (const t of tabs(d).values()) for (const { entry, amount, left } of t.theirs) if (amount > left) back.set(entry.id, (back.get(entry.id) ?? 0) + amount - left);
  }
  const now = { flows: d.flows, back, result: back.size ? d.entries.map((e) => (back.has(e.id) ? { ...e, amount: e.amount - back.get(e.id)! } : e)) : d.entries };
  kept.set(d.entries, now);
  return now;
}
const kept = new WeakMap<Entry[], { flows: Flow[]; back: Map<string, Paise>; result: Entry[] }>();
/**
 * Expenses at what they cost the person: the full amount, less what friends have paid back for it.
 * Budgets, limits and charts use these. Account balances use the full amount, because that is what left the account.
 */
export const costs = (d: Pick<Data, 'entries' | 'flows'>): Entry[] => after(d).result;
