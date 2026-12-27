// Dates are plain local-calendar strings, 'YYYY-MM-DD'. No clock times and no
// time zones, so an expense can never slip into the day before.
export type ISODate = string;
export type MonthKey = string; // 'YYYY-MM'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export const makeISO = (y: number, m: number, d: number): ISODate => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
export const daysInMonth = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function parts(date: ISODate): { y: number; m: number; d: number } {
  return { y: Number(date.slice(0, 4)), m: Number(date.slice(5, 7)), d: Number(date.slice(8, 10)) };
}

export function isISODate(v: unknown): v is ISODate {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const { y, m, d } = parts(v);
  return y >= 1970 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

/** No real date gets this far. Counting towards one would never end. */
export const LAST_YEAR = '2200';

/** Clock time on this phone, 'HH:MM'. */
export const clockTime = (now: Date = new Date()): string => `${pad(now.getHours())}:${pad(now.getMinutes())}`;
let twelve = false;
/** The clock the person chose. The store sets it before every redraw. */
export const showTimesIn = (clock: '24' | '12'): void => { twelve = clock === '12'; };
/** 'HH:MM' as the person reads it: 20:32, or 8:32 pm. */
export function timeText(t: string): string {
  if (!twelve) return t;
  const h = Number(t.slice(0, 2));
  return `${h % 12 || 12}${t.slice(2)} ${h < 12 ? 'am' : 'pm'}`;
}
export const isClockTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** Today on this phone's own calendar. */
export const todayISO = (now: Date = new Date()): ISODate => makeISO(now.getFullYear(), now.getMonth() + 1, now.getDate());

const utc = (date: ISODate) => { const { y, m, d } = parts(date); return Date.UTC(y, m - 1, d); };

export function addDays(date: ISODate, n: number): ISODate {
  const t = new Date(utc(date) + n * 86_400_000);
  return makeISO(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
export const diffDays = (from: ISODate, to: ISODate): number => Math.round((utc(to) - utc(from)) / 86_400_000);

/** n months after `anchor`. Always counted from the original date, so 31 Jan -> 28 Feb -> 31 Mar. */
export function addMonths(anchor: ISODate, n: number): ISODate {
  const { y, m, d } = parts(anchor);
  const index = y * 12 + (m - 1) + n;
  const ny = Math.floor(index / 12);
  const nm = index - ny * 12 + 1;
  return makeISO(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

export const monthOf = (date: ISODate): MonthKey => date.slice(0, 7);
export const shiftMonth = (month: MonthKey, n: number): MonthKey => monthOf(addMonths(`${month}-01`, n));
export function endOfMonth(date: ISODate): ISODate {
  const { y, m } = parts(date);
  return makeISO(y, m, daysInMonth(y, m));
}
/** Days left in the month, counting today. The last day of the month gives 1. */
export const daysLeftInMonth = (today: ISODate): number => diffDays(today, endOfMonth(today)) + 1;

export const monthName = (month: MonthKey): string => MONTHS[Number(month.slice(5, 7)) - 1] ?? '';
export const monthLabel = (month: MonthKey): string => `${monthName(month)} ${month.slice(0, 4)}`;
export function shortDate(date: ISODate, today?: ISODate): string {
  const { y, m, d } = parts(date);
  const base = `${d} ${(MONTHS[m - 1] ?? '').slice(0, 3)}`;
  return today && parts(today).y === y ? base : `${base} ${y}`;
}
/** Leaves the year out when the date is close enough to be obvious. */
export const nearDate = (date: ISODate, today: ISODate): string => (Math.abs(diffDays(today, date)) < 300 ? shortDate(date, date) : shortDate(date, today));
export function dayLabel(date: ISODate, today: ISODate): string {
  const gap = diffDays(date, today);
  if (gap === 0) return 'Today';
  if (gap === 1) return 'Yesterday';
  return `${DAYS[new Date(utc(date)).getUTCDay()]} ${shortDate(date, today)}`;
}
