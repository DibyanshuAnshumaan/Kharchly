import { byCategory, inMonth, total } from './budget.ts';
import { daysInMonth, makeISO, monthOf, parts, shiftMonth, type ISODate, type MonthKey } from './dates.ts';
import { groupIndian, type Paise } from './money.ts';
import { MODES, type Entry, type Mode } from './types.ts';

const length = (month: MonthKey) => { const { y, m } = parts(`${month}-01`); return daysInMonth(y, m); };

/** Spending on each day of the month, starting with the 1st. */
export function daily(entries: Entry[], month: MonthKey): Paise[] {
  const out = new Array<Paise>(length(month)).fill(0);
  for (const e of inMonth(entries, month)) out[parts(e.date).d - 1]! += e.amount;
  return out;
}
export function monthly(entries: Entry[], last: MonthKey, count = 6): { month: MonthKey; amount: Paise }[] {
  const sums = new Map<MonthKey, Paise>();
  for (const e of entries) sums.set(monthOf(e.date), (sums.get(monthOf(e.date)) ?? 0) + e.amount);
  return Array.from({ length: count }, (_, i) => { const month = shiftMonth(last, i - count + 1); return { month, amount: sums.get(month) ?? 0 }; });
}

export interface Comparison { now: Paise; before: Paise; /** The day last month's count stops at, or null for the whole month. */ until: ISODate | null }
/** Against the month before. A month still running is held against the same number of days, so the two are fair. Null when that month is empty. */
export function compare(entries: Entry[], month: MonthKey, today: ISODate): Comparison | null {
  const prev = shiftMonth(month, -1);
  const earlier = inMonth(entries, prev);
  if (!earlier.length) return null;
  const now = total(inMonth(entries, month));
  const { d } = parts(today);
  if (month !== monthOf(today) || d >= length(month)) return { now, before: total(earlier), until: null };
  const { y, m } = parts(`${prev}-01`);
  const until = makeISO(y, m, Math.min(d, length(prev)));
  return { now, before: total(earlier.filter((e) => e.date <= until)), until };
}

export interface Slice { categoryId: string | null; amount: Paise; share: number }
/** The parts of a pie: the biggest categories, and everything else together. */
export function slices(entries: Entry[], most = 6): Slice[] {
  const rows = byCategory(entries);
  const sum = total(rows);
  const top = rows.length > most ? rows.slice(0, most - 1) : rows;
  const rest = total(rows.slice(top.length));
  return [...top, ...(rest > 0 ? [{ categoryId: null, amount: rest }] : [])].map((r) => ({ ...r, share: r.amount / sum }));
}
/** Spending by payment mode. An empty mode stands for what friends paid. */
export function byMode(entries: Entry[]): { mode: Mode | null; amount: Paise }[] {
  return [...MODES.map((m) => m.id), null].map((mode) => ({ mode, amount: total(entries.filter((e) => (e.paidBy ? null : e.mode) === mode)) })).filter((r) => r.amount > 0).sort((a, b) => b.amount - a.amount);
}
/** What had been spent by the end of each day of the month. */
export function running(entries: Entry[], month: MonthKey): Paise[] {
  let sum = 0;
  return daily(entries, month).map((d) => (sum += d));
}
/** How much more or less each category cost than in the month before, up to the same day when the month is still running. The biggest changes first. */
export function changes(entries: Entry[], month: MonthKey, today: ISODate): { categoryId: string; now: Paise; before: Paise }[] {
  const against = compare(entries, month, today);
  if (!against) return [];
  const sums = (list: Entry[]) => new Map(byCategory(list).map((c) => [c.categoryId, c.amount]));
  const now = sums(inMonth(entries, month)), before = sums(inMonth(entries, shiftMonth(month, -1)).filter((e) => !against.until || e.date <= against.until));
  return [...new Set([...now.keys(), ...before.keys()])].map((categoryId) => ({ categoryId, now: now.get(categoryId) ?? 0, before: before.get(categoryId) ?? 0 }))
    .filter((c) => c.now !== c.before).sort((a, b) => Math.abs(b.now - b.before) - Math.abs(a.now - a.before));
}

/** A round number at or above `max`, for the top of a graph. */
export function niceTop(max: Paise): Paise {
  const rupees = Math.max(1, max / 100);
  const power = 10 ** Math.floor(Math.log10(rupees));
  return ([1, 2, 3, 4, 5, 6, 8].find((n) => n * power >= rupees) ?? 10) * power * 100;
}
/** ₹950, ₹13.9K, ₹1.2L, ₹3Cr. For the tight spots on a graph. */
export function shortINR(paise: Paise): string {
  const r = Math.round(paise / 100);
  const cut = (n: number) => (n >= 100 ? String(Math.round(n)) : String(Math.round(n * 10) / 10));
  if (r >= 9_995_000) return `₹${cut(r / 10_000_000)}Cr`;
  if (r >= 99_950) return `₹${cut(r / 100_000)}L`;
  return r >= 1000 ? `₹${cut(r / 1000)}K` : `₹${groupIndian(String(r))}`;
}
