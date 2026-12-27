// Budget that is left when a month ends: on to the next month, into the Emergency Fund, or left alone.
import { budgetFor, total } from './budget.ts';
import { monthOf, parts, shiftMonth, type ISODate, type MonthKey } from './dates.ts';
import { inMonth } from './index.ts';
import type { Paise } from './money.ts';
import { everyday } from './trips.ts';
import type { Data } from './types.ts';

type Some = Pick<Data, 'entries' | 'flows' | 'settings'>;
export interface Budget { /** What was set, and what came over from the month before. */ set: Paise; carried: Paise; amount: Paise }
const MOST = 60; // months in a row
const goesOn = ({ settings: s }: Some, month: MonthKey): boolean => {
  const chosen = s.leftovers.find((l) => l.month === month);
  return chosen ? chosen.to === 'next' : s.unspent === 'next' && s.unspentFrom !== null && month >= s.unspentFrom;
};
/** The budget of a month, with what came over from the one before. Always worked out from the expenses, so a late change to an old month counts too. */
export function budgetIn(d: Some, month: MonthKey, deep = 0): Budget | null {
  const set = budgetFor(d.settings.budgets, month);
  if (set === null) return null;
  const before = shiftMonth(month, -1);
  const carried = deep < MOST && goesOn(d, before) ? unspentIn(d, before, deep + 1) : 0;
  return { set, carried, amount: set + carried };
}
/** What a month left of its budget. Nothing when it had no budget, no expenses, or went over. */
export function unspentIn(d: Some, month: MonthKey, deep = 0): Paise {
  const budget = budgetIn(d, month, deep), entries = inMonth(everyday(d), month);
  return budget && entries.length ? Math.max(0, budget.amount - total(entries)) : 0;
}
/** Asked in the first days of a month. Later, the money has long become part of the new one. */
export const ASK_UNTIL = 10;
/** Last month's leftover, while the person hasn't said what to do with it. */
export function toDecide(d: Some, today: ISODate): { month: MonthKey; amount: Paise } | null {
  const month = shiftMonth(monthOf(today), -1);
  if (d.settings.unspent !== 'ask' || parts(today).d > ASK_UNTIL || d.settings.leftovers.some((l) => l.month === month)) return null;
  const amount = unspentIn(d, month);
  return amount >= 100 ? { month, amount } : null;
}
/** A first target for the Emergency Fund: three months of the budget. */
export const fundTarget = (budget: Paise | null, first: Paise): Paise => Math.max(budget ? budget * 3 : 0, first, 100);
