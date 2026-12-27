import { daysInMonth, endOfMonth, addDays, monthOf, parts, shiftMonth, type ISODate } from './dates.ts';
import { inMonth } from './index.ts';
import type { Paise } from './money.ts';
import { upcoming } from './recurring.ts';
import type { Entry, Recurring } from './types.ts';

export interface Forecast {
  /** Rounded, because it's a guess. */
  amount: Paise;
  spent: Paise; perDay: Paise; toCome: number; bills: Paise;
  /** Large purchases that aren't expected to come again. */
  once: Paise;
}
const EARLIEST = 5; // before that a single day decides everything
const middle = (a: number[]): number => a.sort((x, y) => x - y)[a.length >> 1] ?? 0;
const round = (p: Paise): Paise => { const to = p >= 1000_00 ? 100_00 : 10_00; return Math.round(p / to) * to; };
/**
 * What the month comes to if the days left are like the ones so far. Bills are never repeated: the paid ones are in,
 * and the ones still due are added once. A single large purchase counts once as well, or a new phone on the 5th
 * would be bought again every five days. Null when it's too early to say, or the month is over.
 */
export function forecast(entries: Entry[], rules: Recurring[], today: ISODate): Forecast | null {
  const { y, m, d } = parts(today), toCome = daysInMonth(y, m) - d;
  if (d < EARLIEST || toCome === 0) return null;
  const month = inMonth(entries, monthOf(today)), own = (e: Entry) => !e.recurringId && !e.link;
  const plain = month.filter(own);
  if (plain.length < 3) return null;
  // Month by month, which is already sorted out, so years of expenses aren't gone through for this.
  const from = addDays(today, -60), now = monthOf(today), lately = [now, shiftMonth(now, -1), shiftMonth(now, -2)].flatMap((k) => inMonth(entries, k)).filter((e) => own(e) && e.date > from && e.amount > 0).map((e) => e.amount);
  const most = lately.length >= 8 ? middle(lately) * 10 : Infinity;
  const sum = (list: Entry[]) => list.reduce((n, e) => n + e.amount, 0);
  const once = sum(plain.filter((e) => e.amount > most)), spent = sum(month);
  const perDay = Math.round((sum(plain) - once) / d);
  const bills = upcoming(rules, today, endOfMonth(today)).reduce((n, b) => n + b.rule.amount, 0);
  return { amount: Math.max(round(spent + perDay * toCome + bills), 0), spent, perDay, toCome, bills, once };
}
