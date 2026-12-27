import { find } from './index.ts';
import { paidFrom } from './balance.ts';
import { MODES, modeLabel, type Data, type Entry, type Mode, type Place, type Trip } from './types.ts';
import { formatForeign } from './trips.ts';

// Each expense's words, put together once. They stay until the expense changes, or a name used in it does.
let names: (Pick<Data, 'categories' | 'accounts' | 'people'> & { trips: Trip[] }) | null = null;
let texts = new WeakMap<Entry, string>();
function textOf(e: Entry, d: Data): string {
  let t = texts.get(e);
  if (t === undefined) {
    const friends = e.shares.length || e.paidBy ? [...e.shares.map((x) => x.personId), e.paidBy].map((id) => find(d.people, id)?.name ?? '').join(' ') : '';
    texts.set(e, t = `${e.note} ${find(d.categories, e.categoryId)?.name ?? 'Uncategorised'} ${e.paidBy ? '' : `${modeLabel(e.mode)} ${find(d.accounts, e.accountId)?.name ?? ''}`} ${friends} ${e.amount / 100}${e.tripId === undefined ? '' : ` ${find(d.settings.trips, e.tripId)?.name ?? ''}`}${e.foreign ? ` ${formatForeign(e.foreign).replace(/,/g, '')}` : ''}`.toLowerCase());
  }
  return t;
}
function fresh(d: Data) {
  if (names && names.categories === d.categories && names.accounts === d.accounts && names.people === d.people && names.trips === d.settings.trips) return;
  names = { categories: d.categories, accounts: d.accounts, people: d.people, trips: d.settings.trips };
  texts = new WeakMap();
}
let before: { entries: Entry[]; names: unknown; query: string; found: Entry[] } | null = null;
/** Expenses that hold every word. Another letter only has to look through what the last one found. */
export function search(d: Data, query: string): Entry[] {
  fresh(d);
  const words = query.replace(/[₹,]/g, '').split(/\s+/).filter(Boolean);
  const from = before && before.entries === d.entries && before.names === names && query.startsWith(before.query) ? before.found : d.entries;
  const found = from.filter((e) => { const text = textOf(e, d); return words.every((w) => text.includes(w)); });
  before = { entries: d.entries, names, query, found };
  return found;
}
/** Puts the words together ahead of time, a few hundred at a go, so the first letter doesn't wait for it. Gives false when all is done. */
export function prepareSearch(d: Data, from: number, count: number): boolean {
  fresh(d);
  for (let i = from; i < Math.min(from + count, d.entries.length); i++) textOf(d.entries[i]!, d);
  return from + count < d.entries.length;
}

// ---------- filters ----------
/** What History is narrowed to, on top of the month, the category and the search. Nothing chosen means everything. */
export interface Narrow { modes: Mode[]; places: Place[]; tripId: string | null; min: number | null; max: number | null }
export const WIDE: Narrow = { modes: [], places: [], tripId: null, min: null, max: null };
export const isWide = (n: Narrow): boolean => !n.modes.length && !n.places.length && n.tripId === null && n.min === null && n.max === null;
/** Amounts are the full price, before friends paid anything back: that is the number on the receipt. */
export function narrow(entries: Entry[], n: Narrow): Entry[] {
  if (isWide(n)) return entries;
  return entries.filter((e) => {
    if (n.modes.length && (e.paidBy || !n.modes.includes(e.mode))) return false;
    if (n.places.length) { const from = paidFrom(e); if (from === null || !n.places.includes(from)) return false; }
    return (n.tripId === null || e.tripId === n.tripId) && (n.min === null || e.amount >= n.min) && (n.max === null || e.amount <= n.max);
  });
}
/** Each choice in a few words, with what is left when it's taken off. */
export function choices(n: Narrow, nameOf: { place: (p: Place) => string; trip: (id: string) => string; money: (p: number) => string }): { key: string; label: string; without: Narrow }[] {
  return [
    ...MODES.filter((m) => n.modes.includes(m.id)).map((m) => ({ key: m.id, label: m.label, without: { ...n, modes: n.modes.filter((x) => x !== m.id) } })),
    ...n.places.map((p) => ({ key: `p${p}`, label: nameOf.place(p), without: { ...n, places: n.places.filter((x) => x !== p) } })),
    ...(n.tripId === null ? [] : [{ key: 'trip', label: nameOf.trip(n.tripId), without: { ...n, tripId: null } }]),
    ...(n.min === null && n.max === null ? [] : [{ key: 'amount', label: n.max === null ? `${nameOf.money(n.min!)} or more` : n.min === null ? `Up to ${nameOf.money(n.max)}` : `${nameOf.money(n.min)} to ${nameOf.money(n.max)}`, without: { ...n, min: null, max: null } }]),
  ];
}
