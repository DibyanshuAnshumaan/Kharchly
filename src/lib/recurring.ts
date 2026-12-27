import { addDays, addMonths, diffDays, type ISODate } from './dates.ts';
import type { Entry, Recurring, Repeat } from './types.ts';

type Schedule = Pick<Recurring, 'start' | 'repeat'>;

/** The nth due date (0 = first), always counted from the first one. */
export function dueDate({ start, repeat }: Schedule, n: number): ISODate {
  const every = Math.max(1, Math.floor(repeat.every)) * n;
  switch (repeat.unit) {
    case 'days': return addDays(start, every);
    case 'week': return addDays(start, every * 7);
    case 'month': return addMonths(start, every);
    case 'year': return addMonths(start, every * 12);
  }
}

/** Which due date to start counting at: not far before `after`, so a bill that began years ago isn't counted from its first day. */
function near({ start, repeat }: Schedule, after: ISODate | null): number {
  if (after === null || after <= start) return 0;
  const longest = { days: 1, week: 7, month: 31, year: 366 }[repeat.unit] * Math.max(1, Math.floor(repeat.every));
  return Math.max(0, Math.floor(diffDays(start, after) / longest) - 1);
}
/** Due dates later than `after` (null = from the very first) up to and including `through`. */
export function dueBetween(s: Schedule, after: ISODate | null, through: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let n = near(s, after); ; n++) {
    const date = dueDate(s, n);
    if (date > through) return out;
    if (after === null || date > after) out.push(date);
  }
}

export function nextDue(s: Schedule, after: ISODate | null): ISODate {
  for (let n = near(s, after); ; n++) {
    const date = dueDate(s, n);
    if (after === null || date > after) return date;
  }
}

export const later = (a: ISODate | null, b: ISODate): ISODate => (a !== null && a > b ? a : b);

/**
 * Adds every due date that has arrived since the app last looked, each on its own date.
 * `processedThrough` moves forward with it, so running this again adds nothing, and an
 * automatic entry that was deleted stays deleted.
 */
export function catchUp(rules: Recurring[], today: ISODate, now = Date.now()): { entries: Entry[]; rules: Recurring[] } {
  const entries: Entry[] = [];
  const changed: Recurring[] = [];
  for (const rule of rules) {
    if (rule.paused || !rule.auto || (rule.processedThrough !== null && rule.processedThrough >= today)) continue;
    for (const date of dueBetween(rule, rule.processedThrough, today)) {
      entries.push({
        id: `bill:${rule.id}:${date}`, amount: rule.amount, categoryId: rule.categoryId, note: rule.name,
        mode: rule.mode, accountId: rule.accountId, date, createdAt: now + entries.length, recurringId: rule.id, time: null, link: null, shares: [], paidBy: null,
      });
    }
    changed.push({ ...rule, processedThrough: today });
  }
  return { entries, rules: changed };
}

/** Bills missed while paused are skipped. One due today still counts. */
export const resume = (rule: Recurring, today: ISODate): Recurring =>
  ({ ...rule, paused: false, processedThrough: later(rule.processedThrough, addDays(today, -1)) });

/** What is still to be paid up to `through`. Bills that wait for the person stay in the list after their date. */
export function upcoming(rules: Recurring[], today: ISODate, through: ISODate): { rule: Recurring; date: ISODate }[] {
  return rules
    .filter((r) => !r.paused)
    .flatMap((rule) => dueBetween(rule, rule.auto ? later(rule.processedThrough, today) : rule.processedThrough, through).map((date) => ({ rule, date })))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.rule.createdAt - b.rule.createdAt));
}

export function repeatLabel({ unit, every }: Repeat): string {
  if (unit === 'days') return every === 1 ? 'Every day' : `Every ${every} days`;
  if (every === 1) return { week: 'Weekly', month: 'Monthly', year: 'Yearly' }[unit];
  return `Every ${every} ${unit}s`;
}
