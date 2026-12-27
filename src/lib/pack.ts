import type { Entry } from './types.ts';

// Thousands of separate records are slow to read on a small phone. So all expenses are also kept once more as a single
// text, column by column, which is read about five times as fast. The records stay the truth: every change deletes this
// copy in the same transaction (src/lib/db.ts), and it is written anew when the phone has nothing else to do.
const KEYS = ['id', 'amount', 'categoryId', 'note', 'mode', 'accountId', 'date', 'time', 'createdAt', 'recurringId', 'link', 'shares', 'paidBy'] as const satisfies readonly (keyof Entry)[];
/** Only on some expenses. Their columns are there only when at least one expense has them. */
const EXTRA = ['tripId', 'foreign'] as const satisfies readonly (keyof Entry)[];
/** Below this many, the records are just as quick. */
export const WORTH_PACKING = 300;

/** Null when an expense holds anything this version doesn't know, so nothing can get lost on the way. */
export function pack(entries: Entry[]): string | null {
  let more = false;
  for (const e of entries) {
    const has = EXTRA.reduce((n, k) => n + (e[k] === undefined ? 0 : 1), 0);
    if (has) more = true;
    if (Object.keys(e).length !== KEYS.length + has || !KEYS.every((k) => e[k] !== undefined)) return null;
  }
  return JSON.stringify([...KEYS, ...(more ? EXTRA : [])].map((k) => entries.map((e) => e[k] ?? null)));
}
/** Null when it isn't a whole, sensible copy. The records are read instead. */
export function unpack(text: unknown): Entry[] | null {
  if (typeof text !== 'string') return null;
  try {
    const c = JSON.parse(text) as any[][]; const n = c[0]!.length;
    if ((c.length !== KEYS.length && c.length !== KEYS.length + EXTRA.length) || c.some((x) => x.length !== n)) return null;
    const [id, amount, categoryId, note, mode, accountId, date, time, createdAt, recurringId, link, shares, paidBy] = c as [any[], any[], any[], any[], any[], any[], any[], any[], any[], any[], any[], any[], any[]];
    const out = new Array<Entry>(n);
    for (let i = 0; i < n; i++) out[i] = { id: id[i], amount: amount[i], categoryId: categoryId[i], note: note[i], mode: mode[i], accountId: accountId[i], date: date[i], time: time[i], createdAt: createdAt[i], recurringId: recurringId[i], link: link[i], shares: shares[i], paidBy: paidBy[i] };
    const [trips, foreign] = c.slice(KEYS.length);
    if (trips && foreign) for (let i = 0; i < n; i++) { if (trips[i] !== null) out[i]!.tripId = trips[i]; if (foreign[i] !== null) out[i]!.foreign = foreign[i]; }
    return out;
  } catch { return null; }
}
