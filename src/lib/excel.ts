import { byCategory, total } from './budget.ts';
import { diffDays, monthLabel, monthOf, parts, shiftMonth, type ISODate, type MonthKey } from './dates.ts';
import { newestFirst } from './entries.ts';
import { byMode } from './insights.ts';
import type { Paise } from './money.ts';
import { costs, paidBack } from './people.ts';
import { budgetIn } from './leftover.ts';
import { everyday, formatForeign } from './trips.ts';
import { CASH, modeLabel, type Data, type Entry } from './types.ts';
import { LOOK, makeXlsx, type Cell, type Sheet } from './xlsx.ts';

/** 'YYYY-MM' for a month, or 'YYYY' for a year. */
export type Span = string;
const inside = (date: ISODate, span: Span) => date.startsWith(`${span}-`);
export const spanLabel = (span: Span): string => (span.length === 4 ? span : monthLabel(span));
/** How many expenses a span has, to show before exporting. */
export const countIn = (entries: Entry[], span: Span): number => entries.filter((e) => inside(e.date, span)).length;

const text = (v: string, s?: Cell['s']): Cell => (s === undefined ? { v } : { v, s });
const money = (p: Paise, f?: string, s: Cell['s'] = LOOK.money): Cell => (f ? { v: p / 100, s, f } : { v: p / 100, s });
/** Excel counts days from the end of 1899, and time as part of a day. */
const day = (d: ISODate): Cell => ({ v: diffDays('1970-01-01', d) + 25569, s: LOOK.date });
const clock = (t: string | null): Cell | null => (t ? { v: (Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))) / 1440, s: LOOK.time } : null);
const heads = (left: string[], right: string[] = [], more: string[] = []): Cell[] => [...left.map((t) => text(t, LOOK.head)), ...right.map((t) => text(t, LOOK.headRight)), ...more.map((t) => text(t, LOOK.head))];

/** A summary, every expense, and every rupee that came in or moved, for one month or year. The totals are live formulas. */
export function workbook(d: Data, span: Span, made = new Date()): Uint8Array<ArrayBuffer> {
  const account = (id: string | null) => (id === CASH ? 'Cash' : d.accounts.find((a) => a.id === id)?.name ?? '');
  const friend = (id: string | null) => d.people.find((p) => p.id === id)?.name ?? 'A friend';
  const category = (id: string) => d.categories.find((c) => c.id === id)?.name ?? 'Uncategorised';
  const paidWith = (e: Entry) => (e.paidBy ? `Paid by ${friend(e.paidBy)}` : modeLabel(e.mode));

  const back = paidBack(d);
  const list = newestFirst(d.entries.filter((e) => inside(e.date, span))).reverse();
  const cost = costs(d).filter((e) => inside(e.date, span)); // after what friends have paid back
  const spent = total(cost);
  const last = list.length + 1; // the row of the last expense
  // These two columns are only there when something is in them.
  const trip = (id: string | undefined) => (id === undefined ? '' : d.settings.trips.find((t) => t.id === id)?.name ?? '');
  const travels = list.some((e) => e.tripId !== undefined || e.foreign);
  const expenses: Sheet = {
    name: 'Expenses', widths: [14, 8, 30, 18, 20, 20, 15, 15, 15, 28, ...(travels ? [22, 20] : [])], frozen: 1, ...(list.length ? { filter: `A1:${travels ? 'L' : 'J'}${last}` } : {}),
    rows: [
      heads(['Date', 'Time', 'Note', 'Category', 'Paid With', 'Account'], ['Amount', 'Paid Back', 'Cost to You'], ['Shared With', ...(travels ? ['Trip', 'Other Currency'] : [])]),
      ...list.map((e, i) => {
        const got = back.get(e.id) ?? 0;
        return [day(e.date), clock(e.time), text(e.note), text(category(e.categoryId)), text(paidWith(e)), text(e.paidBy ? '' : account(e.mode === 'cash' ? CASH : e.accountId)),
          money(e.amount), got ? money(got) : null, money(e.amount - got, `G${i + 2}-H${i + 2}`), text(e.shares.map((s) => friend(s.personId)).join(', ')), ...(travels ? [text(trip(e.tripId)), text(e.foreign ? formatForeign(e.foreign) : '')] : [])];
      }),
    ],
  };

  const col = (c: string) => `Expenses!$${c}$2:$${c}$${Math.max(2, last)}`;
  const rows: (Cell | null)[][] = [
    [text(`Kharchly, ${spanLabel(span)}`, LOOK.title)],
    [text(`${list.length} ${list.length === 1 ? 'expense' : 'expenses'}. Amounts are after what friends have paid back.`, LOOK.soft)],
    [],
  ];
  /** One table with a total under it. `match` is the column of the Expenses sheet that names each row. */
  const table = (title: string, match: string, lines: { name: string; amount: Paise }[]) => {
    rows.push(heads([title], ['Spent', 'Share']));
    const first = rows.length + 1, end = rows.length + lines.length;
    for (const l of lines) {
      const r = rows.length + 1;
      rows.push([text(l.name), money(l.amount, `SUMPRODUCT((${col(match)}=A${r})*${col('I')})`), { v: spent ? l.amount / spent : 0, s: LOOK.share, f: `IF(B$${end + 1}=0,0,B${r}/B$${end + 1})` }]);
    }
    rows.push([text('Total', LOOK.bold), money(spent, `SUM(B${first}:B${end})`, LOOK.total), { v: null, s: LOOK.total }], []);
  };
  if (list.length) {
    // Two categories that share a name are one line, because that is how the formulas read them.
    const merged = new Map<string, { name: string; amount: Paise }>();
    for (const { categoryId, amount } of byCategory(cost)) {
      const name = category(categoryId), seen = merged.get(name.toLowerCase());
      if (seen) seen.amount += amount; else merged.set(name.toLowerCase(), { name, amount });
    }
    table('Category', 'D', [...merged.values()].sort((a, b) => b.amount - a.amount));
    const ways = byMode(cost).filter((m) => m.mode !== null).map((m) => ({ name: modeLabel(m.mode!), amount: m.amount }));
    const friends = new Map<string, Paise>();
    for (const e of cost) if (e.paidBy) friends.set(paidWith(e), (friends.get(paidWith(e)) ?? 0) + e.amount);
    table('Paid With', 'E', [...ways, ...[...friends].map(([name, amount]) => ({ name, amount }))]);
  }
  if (span.length === 4) {
    if (list.length) {
      const months = Array.from({ length: 12 }, (_, i) => shiftMonth(`${span}-01`, i)).filter((m) => m >= monthOf(list[0]!.date) && m <= monthOf(list.at(-1)!.date));
      rows.push(heads(['Month'], ['Spent', 'Budget']));
      const at = (m: MonthKey) => { const { y, m: n } = parts(`${m}-01`); return `DATE(${y},${n},1)`; };
      for (const m of months) {
        const budget = budgetIn(d, m)?.amount ?? null;
        rows.push([text(monthLabel(m)), money(total(cost.filter((e) => monthOf(e.date) === m)), `SUMIFS(${col('I')},${col('A')},">="&${at(m)},${col('A')},"<"&${at(shiftMonth(m, 1))})`), budget === null ? null : money(budget)]);
      }
      rows.push([text('Total', LOOK.bold), money(spent, `SUM(B${rows.length - months.length + 1}:B${rows.length})`, LOOK.total), { v: null, s: LOOK.total }]);
    }
  } else {
    const budget = budgetIn(d, span);
    if (budget !== null) {
      rows.push(heads(['Budget'], ['Amount', '']), [text('Monthly budget'), money(budget.set)]);
      const first = rows.length;
      if (budget.carried) rows.push([text(`Left over from ${monthLabel(shiftMonth(span, -1))}`), money(budget.carried)]);
      const plus = `SUM(B${first}:B${rows.length})`;
      rows.push([text('Spent'), money(spent, list.length ? `SUM(${col('I')})` : undefined)]);
      const r = rows.length, counted = total(everyday(d).filter((e) => inside(e.date, span)));
      if (counted !== spent) rows.push([text('Of that, on trips with their own budget'), money(spent - counted)]);
      const trips = counted !== spent ? `+B${rows.length}` : '';
      rows.push([text(counted > budget.amount ? 'Over by' : 'Left', LOOK.bold), money(Math.abs(budget.amount - counted), budget.carried || trips ? `ABS(${plus}-B${r}${trips})` : `ABS(B${r - 1}-B${r})`, LOOK.total), { v: null, s: LOOK.total }]);
    }
  }

  const flows = d.flows.filter((f) => inside(f.date, span)).sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.createdAt - b.createdAt));
  const moves: Sheet = {
    name: 'Money In and Moves', widths: [14, 8, 26, 22, 22, 15, 30], frozen: 1, ...(flows.length ? { filter: `A1:G${flows.length + 1}` } : {}),
    rows: [
      [...heads(['Date', 'Time', 'What', 'From', 'To'], ['Amount']), text('Note', LOOK.head)],
      ...flows.map((f) => [
        day(f.date), clock(f.time), text(f.personId ? (f.to === null ? `Paid back ${friend(f.personId)}` : `${friend(f.personId)} paid back`) : f.from === null ? 'Money in' : 'Moved'),
        text(f.from === null ? (f.personId ? friend(f.personId) : '') : account(f.from)), text(f.to === null ? friend(f.personId) : account(f.to)), money(f.amount), text(f.note),
      ]),
    ],
  };
  return makeXlsx([{ name: 'Summary', upright: true, widths: [30, 18, 16], rows }, expenses, ...(flows.length ? [moves] : [])], made);
}
