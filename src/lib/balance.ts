import type { ISODate } from './dates.ts';
import { whole } from './index.ts';
import type { Paise } from './money.ts';
import { CASH, isCard, type Data, type Entry, type Flow, type Opening, type Place } from './types.ts';

type Moment = { date: string; time: string | null; createdAt: number };
/** Where an expense was paid from. Empty when no account was chosen, or a friend paid. */
export const paidFrom = (e: Pick<Entry, 'mode' | 'accountId' | 'paidBy'>): Place | null => (e.paidBy ? null : e.mode === 'cash' ? CASH : e.accountId);
export const openingOf = (place: Place, d: Pick<Data, 'accounts' | 'settings'>): Opening | null =>
  place === CASH ? d.settings.cashOpening : d.accounts.find((a) => a.id === place)?.opening ?? null;

/**
 * Whether something happened after the balance was entered. An expense from last week that is only
 * logged today was already part of the amount the person typed, so it must not be taken off again.
 */
export function happenedAfter(x: Moment, o: Opening): boolean {
  if (x.date !== o.date) return x.date > o.date;
  return x.time !== null && x.time !== o.time ? x.time > o.time : x.createdAt > o.setAt;
}

/**
 * What a card owes going only by what was logged on it, for a card whose amount was never entered. A payment
 * can't take it past zero, because the part that isn't logged is what the rest of the payment was for.
 */
function loggedOn(card: Place, d: Data, through?: ISODate): Paise {
  const list: (Moment & { change: Paise })[] = [];
  for (const e of d.entries) if (paidFrom(e) === card) list.push({ ...pick(e), change: -e.amount });
  for (const f of d.flows) { if (f.to === card) list.push({ ...pick(f), change: f.amount }); if (f.from === card) list.push({ ...pick(f), change: -f.amount }); }
  return list.filter((x) => !through || x.date <= through)
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : (a.time ?? '') !== (b.time ?? '') ? ((a.time ?? '') < (b.time ?? '') ? -1 : 1) : a.createdAt - b.createdAt))
    .reduce((sum, x) => (x.change > 0 ? Math.min(0, sum + x.change) : sum + x.change), 0);
}

/** What the place holds now, or held at the end of `through`. Null when no balance had been entered for it by then. A credit card always has one. */
export const balanceOf = (place: Place, d: Data, through?: ISODate): Paise | null => (through ? work(place, d, through) : now(place, d));
const now = whole((place, d) => work(place, d));
function work(place: Place, d: Data, through?: ISODate): Paise | null {
  const opening = openingOf(place, d);
  if (!opening && isCard(d.accounts.find((a) => a.id === place))) return loggedOn(place, d, through);
  if (!opening || (through && opening.date > through)) return null;
  const counts = (x: Moment) => happenedAfter(x, opening) && (!through || x.date <= through);
  let sum = opening.amount;
  for (const e of d.entries) if (paidFrom(e) === place && counts(e)) sum -= e.amount;
  for (const f of d.flows) {
    if ((f.to !== place && f.from !== place) || !counts(f)) continue;
    if (f.to === place) sum += f.amount;
    if (f.from === place) sum -= f.amount;
  }
  return sum;
}

export type Activity = { date: string } & ({ kind: 'expense'; entry: Entry } | { kind: 'flow'; flow: Flow; change: Paise } | { kind: 'set'; opening: Opening });
/** Everything that touched a place, latest first, with the moment its balance was entered. */
export const activityOf: (place: Place, d: Data) => Activity[] = whole((place, d) => {
  const opening = openingOf(place, d);
  const list: (Moment & { item: Activity })[] = [];
  for (const entry of d.entries) if (paidFrom(entry) === place) list.push({ ...pick(entry), item: { date: entry.date, kind: 'expense', entry } });
  for (const flow of d.flows) if (flow.to === place || flow.from === place) list.push({ ...pick(flow), item: { date: flow.date, kind: 'flow', flow, change: flow.to === place ? flow.amount : -flow.amount } });
  list.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : (a.time ?? '') !== (b.time ?? '') ? ((a.time ?? '') < (b.time ?? '') ? 1 : -1) : b.createdAt - a.createdAt));
  if (!opening) return list.map((x) => x.item);
  const set: Activity = { date: opening.date, kind: 'set', opening };
  return [...list.filter((x) => happenedAfter(x, opening)).map((x) => x.item), set, ...list.filter((x) => !happenedAfter(x, opening)).map((x) => x.item)];
});
const pick = ({ date, time, createdAt }: Moment): Moment => ({ date, time, createdAt });
