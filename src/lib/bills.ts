import { diffDays, type ISODate } from './dates.ts';
import type { Paise } from './money.ts';
import { dueBetween, later, nextDue, upcoming } from './recurring.ts';
import type { Entry, Link, Recurring, Schedule } from './types.ts';

const schedule = ({ start, processedThrough }: Recurring): Schedule => ({ start, processedThrough });
/** Recharges and the like run for N days from the day they were paid. Rent keeps its date. */
export const countsFromPayment = (rule: Pick<Recurring, 'repeat'>): boolean => rule.repeat.unit === 'days';
/** The first due date nobody has dealt with yet. */
export const nextOpen = (rule: Recurring): ISODate => nextDue(rule, rule.processedThrough);

/** How many days either side of its due date a payment can still be for that bill. */
function reach({ repeat }: Recurring): number {
  const period = { days: 1, week: 7, month: 30, year: 365 }[repeat.unit] * repeat.every;
  return Math.min(20, Math.max(3, Math.floor(period / 2)));
}

export interface Target { due: ISODate; replaces: Entry | null }
/**
 * What a payment made on `paidOn` is for: the next open due date, or, when the app has just added
 * this bill by itself, that same bill. In that case the payment takes the automatic entry's place.
 */
export function targetOf(rule: Recurring, paidOn: ISODate, entries: Entry[]): Target {
  const due = nextOpen(rule);
  if (!rule.auto) return { due, replaces: null };
  const added = entries.filter((e) => e.id.startsWith(`bill:${rule.id}:`)).sort((a, b) => Math.abs(diffDays(a.date, paidOn)) - Math.abs(diffDays(b.date, paidOn)))[0];
  const gap = added ? Math.abs(diffDays(added.date, paidOn)) : Infinity;
  return added && gap <= reach(rule) && gap <= Math.abs(diffDays(paidOn, due)) ? { due: added.id.slice(-10), replaces: added } : { due, replaces: null };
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

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** The bill this expense looks like, if there is one: same name, or same category and amount, near its due date. */
export function suggest(draft: { amount: Paise; categoryId: string; note: string; date: ISODate }, all: { entries: Entry[]; recurring: Recurring[] }): { rule: Recurring; target: Target } | null {
  const note = words(draft.note);
  if (draft.amount <= 0) return null;
  let best: { rule: Recurring; target: Target; score: number } | null = null;
  for (const rule of all.recurring) {
    if (rule.paused) continue;
    const name = words(rule.name);
    // A bus ride isn't the bus pass: the amount has to be in the same range too.
    const close = draft.amount * 2 >= rule.amount && draft.amount <= rule.amount * 2;
    const named = close && note.length >= 3 && (note === name || ` ${note} `.includes(` ${name} `) || ` ${name} `.includes(` ${note} `));
    const alike = rule.categoryId === draft.categoryId && rule.amount === draft.amount;
    if (!named && !alike) continue;
    const target = targetOf(rule, draft.date, all.entries);
    const late = diffDays(target.due, draft.date);
    if (late < -reach(rule) || (rule.auto && late > reach(rule))) continue;
    const score = (named ? 4 : 0) + (alike ? 3 : 0) + (rule.categoryId === draft.categoryId ? 1 : 0) - Math.min(20, Math.abs(late)) / 100;
    if (!best || score > best.score) best = { rule, target, score };
  }
  return best && { rule: best.rule, target: best.target };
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
