import { balanceOf } from './balance.ts';
import { daysInMonth, makeISO, monthOf, parts, shiftMonth, type ISODate, type MonthKey } from './dates.ts';
import type { Paise } from './money.ts';
import type { Account, Data } from './types.ts';

/** That day in a month. The 31st is the last day of a shorter one. */
export function dayIn(month: MonthKey, day: number): ISODate {
  const { y, m } = parts(`${month}-01`);
  return makeISO(y, m, Math.min(day, daysInMonth(y, m)));
}
/** The latest such day up to `date`, and the first one after it. */
const lastOn = (day: number, date: ISODate): ISODate => { const here = dayIn(monthOf(date), day); return here <= date ? here : dayIn(shiftMonth(monthOf(date), -1), day); };
const nextOn = (day: number, date: ISODate): ISODate => { const here = dayIn(monthOf(date), day); return here > date ? here : dayIn(shiftMonth(monthOf(date), 1), day); };

export interface CardBill {
  due: ISODate; state: 'paid' | 'due' | 'today' | 'overdue';
  /** What the statement came to and what is left of it. Null when the app wasn't keeping count by then. */
  billed: Paise | null; left: Paise | null;
}
export interface CardStatus {
  /** What is owed now. Null when no amount has been entered. */
  owed: Paise | null;
  limit: Paise | null; free: Paise | null; percent: number | null;
  /** The next statement, and the bill from the one before it. */
  statement: ISODate | null; bill: CardBill | null;
}

/** The card's limit, statement and bill, worked out from its expenses and payments. */
export function cardStatus(a: Account, d: Data, today: ISODate): CardStatus {
  const balance = balanceOf(a.id, d);
  const owed = balance === null ? null : -balance;
  const { limit = null, statementDay = null, dueDay = null } = a.card ?? {};
  const known = limit !== null && owed !== null;
  return {
    owed, limit, free: known ? limit - Math.max(0, owed) : null,
    percent: known ? Math.max(0, Math.round((owed / limit) * 100)) : null,
    statement: statementDay === null ? null : nextOn(statementDay, today),
    bill: dueDay === null ? null : billOf(a.id, d, today, statementDay, dueDay, owed),
  };
}

function billOf(id: string, d: Data, today: ISODate, statementDay: number | null, dueDay: number, owed: Paise | null): CardBill {
  if (statementDay === null) {
    const now = lastOn(dueDay, today) === today;
    return { due: now ? today : nextOn(dueDay, today), state: owed !== null && owed <= 0 ? 'paid' : now ? 'today' : 'due', billed: null, left: null };
  }
  const closed = lastOn(statementDay, today);
  const due = nextOn(dueDay, closed);
  const then = balanceOf(id, d, closed);
  const billed = then === null ? null : Math.max(0, -then);
  const paid = d.flows.reduce((n, f) => (f.to === id && f.date > closed ? n + f.amount : n), 0);
  const left = owed !== null && owed <= 0 ? 0 : billed === null ? null : Math.max(0, billed - paid);
  // Past its date with no amount known, there is nothing to chase: the next bill is the one that matters.
  if (due < today && left === null) return { due: nextOn(dueDay, nextOn(statementDay, today)), state: 'due', billed: null, left: null };
  return { due, state: left === 0 ? 'paid' : due < today ? 'overdue' : due === today ? 'today' : 'due', billed, left };
}

export interface CardDue { account: Account; date: ISODate; state: CardBill['state']; billed: Paise | null; left: Paise | null }
/** Card bills that fall in a month: the current one, and the dates of the ones after it. */
export function cardBillsIn(month: MonthKey, d: Data, today: ISODate): CardDue[] {
  return d.accounts.filter((a) => !a.archived && a.kind === 'credit' && a.card?.dueDay).flatMap((account): CardDue[] => {
    const { bill } = cardStatus(account, d, today);
    if (!bill) return [];
    const open = bill.state === 'overdue' && month === monthOf(today); // stays in sight until it's paid
    if (monthOf(bill.due) === month || open) return [{ account, date: bill.due, state: bill.state, billed: bill.billed, left: bill.left }];
    const date = dayIn(month, account.card!.dueDay!);
    return date > bill.due && date > today ? [{ account, date, state: 'due', billed: null, left: null }] : [];
  }).sort((a, b) => (a.date < b.date ? -1 : 1));
}
