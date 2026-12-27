import { diffDays, endOfMonth, isISODate, LAST_YEAR, monthOf, type ISODate, type MonthKey } from './dates.ts';
import { allPayments, find, paymentsOf } from './index.ts';
import type { Paise } from './money.ts';
import { dueBetween, later, nextDue, upcoming } from './recurring.ts';
import type { Entry, Link, Recurring, Schedule } from './types.ts';

const schedule = ({ start, processedThrough }: Recurring): Schedule => ({ start, processedThrough });
/** Recharges and the like run for N days from the day they were paid. Rent keeps its date. */
export const countsFromPayment = (rule: Pick<Recurring, 'repeat'>): boolean => rule.repeat.unit === 'days';
/** The first due date nobody has dealt with yet. */
export const nextOpen = (rule: Recurring): ISODate => nextDue(rule, rule.processedThrough);

const period = ({ repeat }: Recurring) => ({ days: 1, week: 7, month: 31, year: 366 })[repeat.unit] * repeat.every;
/** How many days either side of its due date a payment can still be for that bill. */
const reach = (rule: Recurring) => Math.min(20, Math.max(3, Math.floor(period(rule) / 2)));

/** The due date an automatic expense was added for. It is the end of its id, but a made-up backup can put anything there. */
const dayOf = (e: Entry): ISODate => { const end = e.id.startsWith('bill:') ? e.id.slice(-10) : ''; return isISODate(end) && end < LAST_YEAR ? end : e.date; };

export interface Target { due: ISODate; replaces: Entry | null }
/**
 * What a payment made on `paidOn` is for: the next open due date, or, when the app has just added
 * this bill by itself, that same bill. In that case the payment takes the automatic entry's place.
 */
export function targetOf(rule: Recurring, paidOn: ISODate, entries: Entry[]): Target {
  const due = nextOpen(rule);
  if (!rule.auto) return { due, replaces: null };
  const added = paymentsOf(entries, rule.id).filter((e) => e.id.startsWith(`bill:${rule.id}:`)).sort((a, b) => Math.abs(diffDays(a.date, paidOn)) - Math.abs(diffDays(b.date, paidOn)))[0];
  const gap = added ? Math.abs(diffDays(added.date, paidOn)) : Infinity;
  return added && gap <= reach(rule) && gap <= Math.abs(diffDays(paidOn, due)) ? { due: dayOf(added), replaces: added } : { due, replaces: null };
}

/** The bill after `due` has been paid on `paidOn`. */
export function pay(rule: Recurring, paidOn: ISODate, due: ISODate): Recurring {
  return countsFromPayment(rule) ? { ...rule, start: paidOn, processedThrough: paidOn } : { ...rule, processedThrough: later(rule.processedThrough, due) };
}
/** A bill the person pays themselves starts with its latest due date open, not every one since the first. */
export function settleOld(rule: Recurring, today: ISODate): Recurring {
  const past = rule.auto ? [] : dueBetween(rule, rule.processedThrough, today);
  return past.length > 1 ? { ...rule, processedThrough: past.at(-2)! } : rule;
}
/** Leaves out the next due date once. */
export const skip = (rule: Recurring): Recurring => ({ ...rule, processedThrough: nextOpen(rule) });

/** Takes a payment back, unless the bill has moved on or been changed since. */
export function unpay(rule: Recurring, { before, after }: Link): Recurring {
  if (rule.start !== after.start) return rule;
  const same = rule.processedThrough === after.processedThrough;
  const onlyDaysPassed = rule.auto && after.processedThrough !== null && rule.processedThrough !== null && rule.processedThrough > after.processedThrough
    && dueBetween(rule, after.processedThrough, rule.processedThrough).length === 0;
  return same || onlyDaysPassed ? { ...rule, ...before } : rule;
}

export type Draft = Omit<Entry, 'id' | 'createdAt' | 'recurringId' | 'link'>;
export interface Plan { entry: Entry; rules: Recurring[]; drop: string[] }
/** Works out everything that changes when an expense is saved, with or without a bill linked to it. */
export function planExpense(draft: Draft, old: Entry | null, ruleId: string | null, all: { entries: Entry[]; recurring: Recurring[] }, fresh: { id: string; createdAt: number }): Plan {
  const changed = new Map<string, Recurring>();
  const get = (id: string) => changed.get(id) ?? all.recurring.find((r) => r.id === id) ?? null;
  const drop: string[] = [];
  if (old?.link) { const r = get(old.link.ruleId); if (r) changed.set(r.id, unpay(r, old.link)); }
  let link: Link | null = null;
  const rule = ruleId ? get(ruleId) : null;
  if (rule) {
    const kept = old?.link?.ruleId === rule.id ? old.link : null; // still the payment for the same due date
    const t: Target = kept ? { due: kept.due, replaces: null } : targetOf(rule, draft.date, all.entries.filter((e) => e.id !== old?.id));
    if (t.replaces) drop.push(t.replaces.id);
    const after = t.replaces && !countsFromPayment(rule) ? rule : pay(rule, draft.date, t.due);
    link = { ruleId: rule.id, due: t.due, before: schedule(rule), after: schedule(after) };
    changed.set(rule.id, after);
  }
  const automatic = old !== null && old.link === null ? old.recurringId : null;
  return {
    entry: { ...draft, id: old?.id ?? fresh.id, createdAt: old?.createdAt ?? fresh.createdAt, recurringId: rule ? rule.id : automatic, link },
    rules: [...changed.values()], drop,
  };
}

/** Small letters and digits only, for comparing names. */
export const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export interface Match { rule: Recurring; target: Target }
/**
 * The bill to ask about when an expense is saved. The bill's full name in the note always counts, whatever
 * the amount. Part of the name needs a similar amount, and no name needs the same category and amount.
 */
export function suggest(draft: { amount: Paise; categoryId: string; note: string; date: ISODate }, all: { entries: Entry[]; recurring: Recurring[] }): Match | null {
  const note = words(draft.note);
  if (draft.amount <= 0) return null;
  let best: (Match & { score: number }) | null = null;
  for (const rule of all.recurring) {
    if (rule.paused) continue;
    const name = words(rule.name);
    const named = name !== '' && ` ${note} `.includes(` ${name} `);
    // A bus ride isn't the bus pass, so a part of the name isn't enough by itself.
    const partly = note.length >= 3 && ` ${name} `.includes(` ${note} `) && draft.amount * 2 >= rule.amount && draft.amount <= rule.amount * 2;
    const alike = rule.categoryId === draft.categoryId && rule.amount === draft.amount;
    if (!named && !partly && !alike) continue;
    const target = targetOf(rule, draft.date, all.entries);
    const early = diffDays(draft.date, target.due);
    // By name: up to one whole period ahead, or late by any number of days.
    if (named ? early > Math.max(31, period(rule)) + 7 : early > reach(rule) || (rule.auto && early < -reach(rule))) continue;
    const score = (named ? 8 : partly ? 4 : 0) + (alike ? 3 : 0) + (rule.categoryId === draft.categoryId ? 1 : 0) - Math.min(20, Math.abs(early)) / 100;
    if (!best || score > best.score) best = { rule, target, score };
  }
  return best && { rule: best.rule, target: best.target };
}

export type BillState = 'paused' | 'overdue' | 'today' | 'paid' | 'due';
export interface Status { state: BillState; /** The next date to pay. */ due: ISODate; paidOn: ISODate | null }
/** Paid, until the next date arrives. Overdue once that date has passed without a payment. */
export function statusOf(rule: Recurring, entries: Entry[], today: ISODate): Status {
  const due = nextOpen(rule);
  let settled: ISODate | null = null, paidOn: ISODate | null = null;
  for (const e of paymentsOf(entries, rule.id)) {
    const at = e.link ? (countsFromPayment(rule) ? e.link.after.start : e.link.due) : dayOf(e);
    if (settled === null || at > settled) { settled = at; paidOn = e.date; }
  }
  const paid = settled !== null && nextDue(rule, settled) === due;
  const state: BillState = rule.paused ? 'paused' : due < today ? 'overdue' : due === today ? 'today' : paid ? 'paid' : 'due';
  return { state, due, paidOn: paid ? paidOn : null };
}

export interface Bill { rule: Recurring; date: ISODate; overdue: boolean; more: number }
/** One line per bill: its next open date this month, and how many more follow. */
export function billsDue(rules: Recurring[], today: ISODate, through: ISODate): Bill[] {
  const out = new Map<string, Bill>();
  for (const { rule, date } of upcoming(rules, today, through)) {
    const seen = out.get(rule.id);
    if (seen) seen.more++; else out.set(rule.id, { rule, date, overdue: date < today, more: 0 });
  }
  return [...out.values()];
}

/** One bill on one date, paid or still to pay. `rule` is empty when the recurring expense has been deleted since. */
export interface Due { key: string; rule: Recurring | null; entry: Entry | null; name: string; categoryId: string; date: ISODate; amount: Paise; state: 'paid' | 'overdue' | 'today' | 'upcoming' }
/** Every bill of a month in date order. The current month also carries the ones still open from before it. */
export function billsIn(month: MonthKey, all: { entries: Entry[]; recurring: Recurring[] }, today: ISODate): Due[] {
  const out: Due[] = [];
  for (const entry of allPayments(all.entries)) {
    const rule = find(all.recurring, entry.recurringId) ?? null;
    const date = entry.link && !(rule && countsFromPayment(rule)) ? entry.link.due : dayOf(entry);
    if (monthOf(date) === month) out.push({ key: entry.id, rule, entry, name: rule?.name ?? (entry.note || 'Bill'), categoryId: entry.categoryId, date, amount: entry.amount, state: 'paid' });
  }
  const now = monthOf(today);
  for (const { rule, date } of upcoming(all.recurring, today, endOfMonth(`${month}-01`))) {
    if (monthOf(date) !== month && !(month === now && date < today)) continue;
    out.push({ key: `${rule.id}:${date}`, rule, entry: null, name: rule.name, categoryId: rule.categoryId, date, amount: rule.amount, state: date < today ? 'overdue' : date === today ? 'today' : 'upcoming' });
  }
  return out.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.name < b.name ? -1 : 1));
}
