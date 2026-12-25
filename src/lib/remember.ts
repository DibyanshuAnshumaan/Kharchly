import { words } from './bills.ts';
import { diffDays, type ISODate } from './dates.ts';
import type { Paise } from './money.ts';
import type { Entry, Mode } from './types.ts';

/** An expense the person adds again and again, ready to be added once more. */
export interface Memory { key: string; note: string; amount: Paise; categoryId: string; mode: Mode; accountId: string | null; times: number; score: number }

/** Each name in the form it's compared in, worked out once. */
const keys = new Map<string, string>();
const keyOf = (note: string): string => { let k = keys.get(note); if (k === undefined) { k = words(note); if (keys.size > 5000) keys.clear(); keys.set(note, k); } return k; };

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
/** Minutes between two clock times, the short way round midnight. */
const apart = (a: string, b: string) => { const gap = Math.abs(minutes(a) - minutes(b)); return Math.min(gap, 1440 - gap); };

/** The amount paid most often lately. If none stands out, the latest one. */
function usual(newest: Entry[]): Paise {
  const counts = new Map<Paise, number>();
  for (const e of newest.slice(0, 6)) counts.set(e.amount, (counts.get(e.amount) ?? 0) + 1);
  let best = newest[0]!.amount;
  for (const [amount, n] of counts) if (n > counts.get(best)!) best = amount;
  return best;
}

/**
 * Past expenses to offer while adding a new one, the likeliest first.
 * With nothing typed: the ones added most, and most of all around this time of day.
 * With a note started: the ones whose name begins that way.
 */
export function recall(entries: Entry[], typed: string, now: { date: ISODate; time: string }, usable: (e: Entry) => boolean = () => true, most = 6): Memory[] {
  const query = words(typed);
  const groups = new Map<string, Entry[]>();
  for (const e of entries) {
    // Recurring expenses add themselves, and a shared one is different every time.
    if (!e.note || e.recurringId || e.paidBy || e.shares.length || !usable(e)) continue;
    const key = keyOf(e.note);
    if (!key || (query && !` ${key}`.includes(` ${query}`))) continue;
    const seen = groups.get(key);
    if (seen) seen.push(e); else groups.set(key, [e]);
  }
  const found: Memory[] = [];
  for (const [key, list] of groups) {
    if (!query && list.length < 2) continue;
    list.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.createdAt - a.createdAt));
    let score = 0;
    for (const e of list) score += 0.5 ** (Math.max(0, diffDays(e.date, now.date)) / 30) * (!query && e.time && apart(e.time, now.time) <= 90 ? 3 : 1);
    if (query && key.startsWith(query)) score *= key === query ? 100 : 2;
    const { note, categoryId, mode, accountId } = list[0]!;
    found.push({ key, note, amount: usual(list), categoryId, mode, accountId, times: list.length, score });
  }
  return found.sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : 1)).slice(0, most);
}
