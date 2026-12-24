import { clockTime, isClockTime, todayISO } from './dates.ts';
import type { Entry } from './types.ts';

/** Latest day first, then latest time. Expenses with no time go last within their day. */
export const newestFirst = (entries: Entry[]): Entry[] => [...entries].sort((a, b) => {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  const x = a.time ?? '', y = b.time ?? '';
  if (x !== y) return x < y ? 1 : -1;
  return b.createdAt - a.createdAt;
});

/** Expenses saved before version 1.2.0 have no time. If one was logged on its own day, use that moment. */
export function withTime(e: Omit<Entry, 'time'> & { time?: unknown }): Entry {
  if (e.time === null || isClockTime(e.time)) return e as Entry;
  const logged = new Date(e.createdAt);
  return { ...e, time: !e.recurringId && todayISO(logged) === e.date ? clockTime(logged) : null };
}
