import { addDays, diffDays, isISODate, type ISODate } from './dates.ts';
import type { Paise } from './money.ts';
import { costs } from './people.ts';
import type { Data, Entry, Foreign, Trip } from './types.ts';

/** Where people from India travel most, by name. */
export const CURRENCIES: { code: string; name: string }[] = [
  ['AUD', 'Australian dollar'], ['BHD', 'Bahraini dinar'], ['BDT', 'Bangladeshi taka'], ['BRL', 'Brazilian real'], ['GBP', 'British pound'], ['CAD', 'Canadian dollar'], ['CNY', 'Chinese yuan'], ['CZK', 'Czech koruna'], ['DKK', 'Danish krone'],
  ['EGP', 'Egyptian pound'], ['EUR', 'Euro'], ['GEL', 'Georgian lari'], ['HKD', 'Hong Kong dollar'], ['HUF', 'Hungarian forint'], ['IDR', 'Indonesian rupiah'], ['ILS', 'Israeli shekel'], ['JPY', 'Japanese yen'], ['KZT', 'Kazakhstani tenge'], ['KES', 'Kenyan shilling'],
  ['KWD', 'Kuwaiti dinar'], ['MYR', 'Malaysian ringgit'], ['MVR', 'Maldivian rufiyaa'], ['MUR', 'Mauritian rupee'], ['NPR', 'Nepalese rupee'], ['NZD', 'New Zealand dollar'], ['NOK', 'Norwegian krone'], ['OMR', 'Omani rial'], ['PHP', 'Philippine peso'], ['PLN', 'Polish zloty'],
  ['QAR', 'Qatari riyal'], ['RUB', 'Russian rouble'], ['SAR', 'Saudi riyal'], ['SGD', 'Singapore dollar'], ['ZAR', 'South African rand'], ['KRW', 'South Korean won'], ['LKR', 'Sri Lankan rupee'], ['SEK', 'Swedish krona'], ['CHF', 'Swiss franc'], ['TWD', 'Taiwan dollar'],
  ['THB', 'Thai baht'], ['TRY', 'Turkish lira'], ['AED', 'UAE dirham'], ['USD', 'US dollar'], ['VND', 'Vietnamese dong'],
].map(([code, name]) => ({ code: code!, name: name! }));
export const isCurrency = (v: unknown): v is string => CURRENCIES.some((c) => c.code === v);
/** Rupees for one of the other currency. */
export const MOST_RATE = 100_000;
export const isRate = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= MOST_RATE;
/** Keeps digits and one dot, with up to six decimals: one rupiah is less than a paisa. */
export function cleanRate(text: string): string {
  const [whole = '', ...rest] = text.replace(/[^\d.]/g, '').split('.');
  const w = whole.replace(/^0+(?=\d)/, '').slice(0, 6);
  return rest.length ? `${w || '0'}.${rest.join('').slice(0, 6)}` : w;
}
/** Both sides count in hundredths, so the rate is all that is needed. */
export const toRupees = (amount: number, rate: number): Paise => Math.round(amount * rate);
/** 'THB 1,234.50', with groups of three digits as the rest of the world writes them. */
export function formatForeign({ code, amount }: Pick<Foreign, 'code' | 'amount'>): string {
  const rest = amount % 100;
  return `${code} ${groupThree(String(Math.floor(amount / 100)))}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}
export const groupThree = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export const byStart = (trips: Trip[]): Trip[] => [...trips].sort((a, b) => (a.start !== b.start ? (a.start < b.start ? 1 : -1) : b.createdAt - a.createdAt));
const covers = (t: Trip, date: ISODate) => t.start <= date && (t.end === null || date <= t.end);
/** The trip a day belongs to. When two overlap, the one that started later. */
export const tripOn = (trips: Trip[], date: ISODate): Trip | undefined => byStart(trips).find((t) => covers(t, date));
/** Trips worth offering for an expense: on now, still ahead, or over for less than two months. */
export const tripsNear = (trips: Trip[], today: ISODate): Trip[] => byStart(trips).filter((t) => t.end === null || t.end >= addDays(today, -60));
export const isTrip = (t: Trip): boolean => isISODate(t.start) && (t.end === null || t.end >= t.start);

/** Expenses of trips that have a budget of their own leave the monthly budget, the limits and the forecast alone. */
export function everyday(d: Pick<Data, 'entries' | 'flows' | 'settings'>): Entry[] {
  const all = costs(d), apart = new Set(d.settings.trips.filter((t) => t.apart).map((t) => t.id));
  if (!apart.size) return all;
  const seen = kept.get(all);
  if (seen && seen.trips === d.settings.trips) return seen.list;
  const some = all.some((e) => e.tripId !== undefined && apart.has(e.tripId));
  const list = some ? all.filter((e) => e.tripId === undefined || !apart.has(e.tripId)) : all;
  kept.set(all, { trips: d.settings.trips, list });
  return list;
}
const kept = new WeakMap<Entry[], { trips: Trip[]; list: Entry[] }>();

export interface TripNow {
  /** After what friends have paid back. */
  spent: Paise; entries: Entry[]; left: Paise | null;
  state: 'ahead' | 'on' | 'over';
  /** Today's day of the trip, and how many there are. Empty while no end is known. */
  day: number; days: number | null;
  /** What can be spent on each day that is left, counting today. */
  perDay: Paise | null;
  /** Everything paid in another currency, per currency. */
  foreign: { code: string; amount: number }[];
}
export function tripNow(t: Trip, d: Pick<Data, 'entries' | 'flows'>, today: ISODate): TripNow {
  const entries = costs(d).filter((e) => e.tripId === t.id), spent = entries.reduce((n, e) => n + e.amount, 0);
  const state = today < t.start ? 'ahead' : t.end !== null && today > t.end ? 'over' : 'on';
  const days = t.end === null ? null : diffDays(t.start, t.end) + 1, day = diffDays(t.start, today) + 1;
  const left = t.budget === null ? null : t.budget - spent;
  const toGo = days === null || state === 'over' ? null : state === 'ahead' ? days : days - day + 1;
  const sums = new Map<string, number>();
  for (const e of entries) if (e.foreign) sums.set(e.foreign.code, (sums.get(e.foreign.code) ?? 0) + e.foreign.amount);
  return { spent, entries, left, state, day, days, perDay: left === null || !toGo ? null : Math.max(0, Math.floor(left / toGo / 100) * 100), foreign: [...sums].map(([code, amount]) => ({ code, amount })) };
}
/** Expenses from the days of a trip that aren't in any. Bills add themselves wherever the person is, so they are left out. */
export const missedBy = (t: Trip, entries: Entry[], today: ISODate): Entry[] => entries.filter((e) => e.date >= t.start && e.date <= (t.end ?? today) && e.tripId === undefined && !e.recurringId);
