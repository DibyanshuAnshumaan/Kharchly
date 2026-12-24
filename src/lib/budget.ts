import { daysLeftInMonth, endOfMonth, monthOf, type ISODate, type MonthKey } from './dates.ts';
import type { Paise } from './money.ts';
import { upcoming } from './recurring.ts';
import type { Entry, Recurring, Settings } from './types.ts';

export function budgetFor(budgets: Settings['budgets'], month: MonthKey): Paise | null {
  let best: Settings['budgets'][number] | null = null;
  for (const b of budgets) if (b.from <= month && (!best || b.from > best.from)) best = b;
  return best && best.amount > 0 ? best.amount : null;
}

/** Changes the budget from `month` onwards and leaves earlier months as they were. */
export const withBudget = (budgets: Settings['budgets'], month: MonthKey, amount: Paise): Settings['budgets'] =>
  [...budgets.filter((b) => b.from < month), { from: month, amount }];

export const inMonth = (entries: Entry[], month: MonthKey): Entry[] => entries.filter((e) => monthOf(e.date) === month);
export const total = (entries: { amount: Paise }[]): Paise => entries.reduce((sum, e) => sum + e.amount, 0);

export function byCategory(entries: Entry[]): { categoryId: string; amount: Paise }[] {
  const sums = new Map<string, Paise>();
  for (const e of entries) sums.set(e.categoryId, (sums.get(e.categoryId) ?? 0) + e.amount);
  return [...sums].map(([categoryId, amount]) => ({ categoryId, amount })).sort((a, b) => b.amount - a.amount);
}

export interface SafeToSpend {
  budget: Paise; spent: Paise; budgetLeft: Paise; bills: { rule: Recurring; date: ISODate }[];
  held: Paise; available: Paise; daysLeft: number; perDay: Paise;
}

/** (budget left - bills still due this month) / days left, counting today. Rounded down to a whole rupee. */
export function safeToSpend(budget: Paise, entries: Entry[], rules: Recurring[], today: ISODate, holdBills: boolean): SafeToSpend {
  const spent = total(inMonth(entries, monthOf(today)));
  const bills = upcoming(rules, today, endOfMonth(today));
  const held = holdBills ? bills.reduce((sum, b) => sum + b.rule.amount, 0) : 0;
  const budgetLeft = budget - spent;
  const available = budgetLeft - held;
  const daysLeft = daysLeftInMonth(today);
  const perDay = available > 0 ? Math.floor(available / daysLeft / 100) * 100 : 0;
  return { budget, spent, budgetLeft, bills, held, available, daysLeft, perDay };
}
