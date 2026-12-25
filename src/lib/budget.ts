import { daysLeftInMonth, endOfMonth, monthOf, type ISODate, type MonthKey } from './dates.ts';
import type { Paise } from './money.ts';
import { upcoming } from './recurring.ts';
import type { Category, Entry, FromMonth, Recurring } from './types.ts';

export function budgetFor(budgets: FromMonth[], month: MonthKey): Paise | null {
  let best: FromMonth | null = null;
  for (const b of budgets) if (b.from <= month && (!best || b.from > best.from)) best = b;
  return best && best.amount > 0 ? best.amount : null;
}

/** Changes the budget from `month` onwards and leaves earlier months as they were. */
export const withBudget = (budgets: FromMonth[], month: MonthKey, amount: Paise): FromMonth[] =>
  [...budgets.filter((b) => b.from < month), { from: month, amount }];

export const inMonth = (entries: Entry[], month: MonthKey): Entry[] => entries.filter((e) => monthOf(e.date) === month);
export const total = (entries: { amount: Paise }[]): Paise => entries.reduce((sum, e) => sum + e.amount, 0);

export function byCategory(entries: Entry[]): { categoryId: string; amount: Paise }[] {
  const sums = new Map<string, Paise>();
  for (const e of entries) sums.set(e.categoryId, (sums.get(e.categoryId) ?? 0) + e.amount);
  return [...sums].map(([categoryId, amount]) => ({ categoryId, amount })).filter((r) => r.amount > 0).sort((a, b) => b.amount - a.amount);
}

export type LimitState = 'fine' | 'near' | 'over';
export interface Limit { category: Category; limit: Paise; spent: Paise; left: Paise; percent: number; state: LimitState }
/** Categories with a limit in `month`, the most used up first. 80% counts as near. */
export function limitsIn(categories: Category[], entries: Entry[], month: MonthKey): Limit[] {
  const spentBy = new Map(byCategory(inMonth(entries, month)).map((c) => [c.categoryId, c.amount]));
  return categories.filter((c) => !c.archived).flatMap((category): Limit[] => {
    const limit = budgetFor(category.limits, month);
    if (limit === null) return [];
    const spent = spentBy.get(category.id) ?? 0;
    const state: LimitState = spent > limit ? 'over' : spent * 100 >= limit * 80 ? 'near' : 'fine';
    return [{ category, limit, spent, left: limit - spent, percent: Math.floor((spent * 100) / limit), state }];
  }).sort((a, b) => b.spent / b.limit - a.spent / a.limit || a.category.order - b.category.order);
}

/** The limit to mention after an expense was saved: when it passes 80%, and every time while it is over. */
export function limitToMention(categories: Category[], categoryId: string, before: Entry[], after: Entry[], month: MonthKey): Limit | null {
  const at = (entries: Entry[]) => limitsIn(categories, entries, month).find((l) => l.category.id === categoryId);
  const now = at(after), was = at(before);
  if (!now || !was || now.spent <= was.spent) return null;
  return now.state === 'over' || (now.state === 'near' && was.state === 'fine') ? now : null;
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
