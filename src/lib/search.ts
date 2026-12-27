import { find } from './index.ts';
import { modeLabel, type Data, type Entry } from './types.ts';

// Each expense's words, put together once. They stay until the expense changes, or a name used in it does.
let names: Pick<Data, 'categories' | 'accounts' | 'people'> | null = null;
let texts = new WeakMap<Entry, string>();
function textOf(e: Entry, d: Data): string {
  let t = texts.get(e);
  if (t === undefined) {
    const friends = e.shares.length || e.paidBy ? [...e.shares.map((x) => x.personId), e.paidBy].map((id) => find(d.people, id)?.name ?? '').join(' ') : '';
    texts.set(e, t = `${e.note} ${find(d.categories, e.categoryId)?.name ?? 'Uncategorised'} ${e.paidBy ? '' : `${modeLabel(e.mode)} ${find(d.accounts, e.accountId)?.name ?? ''}`} ${friends} ${e.amount / 100}`.toLowerCase());
  }
  return t;
}
function fresh(d: Data) {
  if (names && names.categories === d.categories && names.accounts === d.accounts && names.people === d.people) return;
  names = { categories: d.categories, accounts: d.accounts, people: d.people };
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
