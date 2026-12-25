import { balanceOf, paidFrom } from './balance.ts';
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
  /** What is owed now, below zero when too much was paid. */
  owed: Paise;
  /** `used` is a part of one, never rounded, so a small purchase still shows. */
  limit: Paise | null; free: Paise | null; used: number | null;
  /** The next statement, and the bill from the one before it. */
  statement: ISODate | null; bill: CardBill | null;
}

/** "9%", or "Under 1%" instead of a nought that looks like nothing happened. */
export const usedText = (used: number): string => (used > 0 && used < 0.01 ? 'Under 1%' : `${Math.round(used * 100)}%`);

/** The card's limit, statement and bill, worked out from its expenses and payments. */
export function cardStatus(a: Account, d: Data, today: ISODate): CardStatus {
  const owed = -(balanceOf(a.id, d) ?? 0) || 0;
  const { limit = null, statementDay = null, dueDay = null } = a.card ?? {};
  return {
    owed, limit, free: limit === null ? null : limit - Math.max(0, owed), used: limit === null ? null : Math.max(0, owed / limit),
    statement: statementDay === null ? null : nextOn(statementDay, today),
    bill: dueDay === null ? null : billOf(a.id, d, today, statementDay, dueDay, owed),
  };
}

function billOf(id: string, d: Data, today: ISODate, statementDay: number | null, dueDay: number, owed: Paise): CardBill {
  if (statementDay === null) {
    const now = lastOn(dueDay, today) === today;
    return { due: now ? today : nextOn(dueDay, today), state: owed <= 0 ? 'paid' : now ? 'today' : 'due', billed: null, left: null };
  }
  const closed = lastOn(statementDay, today);
  const due = nextOn(dueDay, closed);
  // With no amount ever entered, only a card already in use by then can say what its bill was.
  const known = d.accounts.find((a) => a.id === id)?.opening || d.entries.some((e) => paidFrom(e) === id && e.date <= closed);
  const then = known ? balanceOf(id, d, closed) : null;
  const billed = then === null ? null : Math.max(0, -then);
  const paid = d.flows.reduce((n, f) => (f.to === id && f.date > closed ? n + f.amount : n), 0);
  const left = owed <= 0 ? 0 : billed === null ? null : Math.max(0, billed - paid);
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
