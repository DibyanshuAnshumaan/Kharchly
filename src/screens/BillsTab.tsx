import { useState, type ReactNode } from 'react';
import { IoAdd, IoCheckmark } from 'react-icons/io5';
import { billsIn, nextOpen, type Due } from '../lib/bills.ts';
import { cardBillsIn, type CardDue } from '../lib/cards.ts';
import { clockTime, dayLabel, daysInMonth, diffDays, makeISO, monthLabel, monthOf, nearDate, parts, shiftMonth, type ISODate, type MonthKey } from '../lib/dates.ts';
import { useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { saveExpense, useStore } from '../lib/store.ts';
import type { Recurring } from '../lib/types.ts';
import { Badge, BigButton, Empty, Well } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { RoundButton, TextButton } from '../ui/Sheet.tsx';
import { Glyph } from '../ui/icons.tsx';
import { useUI } from '../ui/nav.ts';
import { useBill } from './Bills.tsx';
import { MonthButtons } from './Home.tsx';
import { RecurringSheet } from './Manage.tsx';

type Part = 'upcoming' | 'overdue' | 'paid';
const PARTS: { id: Part; label: string; empty: string }[] = [
  { id: 'upcoming', label: 'Upcoming', empty: 'Nothing left to pay this month.' }, { id: 'overdue', label: 'Overdue', empty: 'Nothing is overdue.' }, { id: 'paid', label: 'Paid', empty: 'Nothing paid yet.' },
];
const COLOR: Record<Part, string> = { upcoming: 'text-tint', overdue: 'text-danger', paid: 'text-good' };
const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const partOf = (state: Due['state'] | CardDue['state']): Part => (state === 'paid' ? 'paid' : state === 'overdue' ? 'overdue' : 'upcoming');
/** A recurring expense or a credit card's bill, side by side in one list. */
interface Item { key: string; name: string; icon: string; well: ReactNode; date: ISODate; amount: number | null; part: Part; today: boolean; detail: string; open: () => void; pay: ReactNode }

export function BillsTab() {
  const { today, data } = useStore();
  const { edit, push } = useUI();
  const bill = useBill();
  const now = monthOf(today);
  const [picked, setPicked] = useState<MonthKey | null>(null);
  const [part, setPart] = useState<Part | null>(null);
  const [day, setDay] = useState<ISODate | null>(null);
  const [adding, setAdding] = useState(false);
  const month = picked ?? now;
  const go = (m: MonthKey) => { setPicked(m === now ? null : m); setDay(null); setPart(null); };
  const { find } = useCategories();
  const items: Item[] = [
    ...billsIn(month, data, today).map((d): Item => {
      const c = find(d.categoryId);
      return { key: d.key, name: d.name, icon: c.icon, well: <Badge icon={c.icon} color={c.color} />, date: d.date, amount: d.amount, part: partOf(d.state), today: d.state === 'today',
        detail: d.entry ? `Paid ${nearDate(d.entry.date, today)}` : whenText(d.date, today), open: () => (d.entry ? edit(d.entry) : d.rule && bill.show(d.rule)), pay: !d.entry && d.rule ? <PaidButton rule={d.rule} first={d.date} today={today} /> : null };
    }),
    ...cardBillsIn(month, data, today).map((c): Item => ({
      key: c.account.id, name: `${c.account.name} bill`, icon: 'card', well: <Well><Glyph name="card" /></Well>, date: c.date, amount: c.state === 'paid' ? c.billed : c.left, part: partOf(c.state), today: c.state === 'today',
      detail: c.state === 'paid' ? 'Paid' : whenText(c.date, today), open: () => push(`place-${encodeURIComponent(c.account.id)}`), pay: null,
    })),
  ].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const of = (p: Part) => items.filter((d) => d.part === p);
  const shown = part ?? (of('overdue').length ? 'overdue' : of('upcoming').length || !of('paid').length ? 'upcoming' : 'paid');
  const list = day ? items.filter((d) => d.date === day) : of(shown);

  if (!data.recurring.length && !data.entries.some((e) => e.recurringId) && !data.accounts.some((x) => !x.archived && x.card?.dueDay)) {
    return (
      <Page title="Bills">
        <Empty icon="receipt" title="Never miss a bill"><p className="mb-6">Add rent, recharges and subscriptions once. Each one shows up here on its due date, and Kharchly can log it for you.</p><BigButton onClick={() => setAdding(true)}>Add a Bill</BigButton></Empty>
        {adding && <RecurringSheet onClose={() => setAdding(false)} />}
      </Page>
    );
  }
  return (
    <Page wide title="Bills" trailing={<div className="flex gap-2"><MonthButtons month={month} onChange={go} last={shiftMonth(now, 12)} /><RoundButton label="Add a bill" onClick={() => setAdding(true)}><IoAdd aria-hidden /></RoundButton></div>}>
      <div className="mb-4 flex items-baseline justify-between gap-3 px-1 text-sub text-second">
        <h2>{monthLabel(month)}</h2>{items.length > 0 && <span>{of('paid').length} of {items.length} paid</span>}
      </div>
      <div className="wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-8">
      <Calendar key={month} month={month} today={today} items={items} day={day} onDay={(d) => setDay(d === day ? null : d)} />
      <div>
      {day ? <div className="mt-6 mb-2 flex wide:mt-0 min-h-[58px] items-center justify-between pl-1"><h3 className="font-semibold">{dayLabel(day, today)}</h3><TextButton onClick={() => setDay(null)}>Show All</TextButton></div> : (
        <div role="group" aria-label="Bills to show" className="mt-6 mb-2 grid grid-cols-3 gap-1 wide:mt-0">
          {PARTS.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={id === shown} onClick={() => setPart(id)} className={`min-h-[58px] rounded-[20px] px-2 text-center transition-colors duration-200 ${id === shown ? 'lens' : ''}`}>
              <span className="block text-foot text-second">{label}</span><span className={`block tabular-nums ${id === shown ? 'font-semibold' : ''} ${id === 'overdue' && of(id).length ? 'text-danger' : ''}`}>{formatINR(of(id).reduce((n, d) => n + (d.amount ?? 0), 0))}</span>
            </button>
          ))}
        </div>
      )}
      <section className="card mb-6 overflow-hidden rounded-[26px]">
        {list.map((d) => <BillRow key={d.key} item={d} />)}
        {!list.length && <p className="px-4 py-6 text-center text-sub text-second">{PARTS.find((p) => p.id === shown)!.empty}</p>}
      </section>
      {data.recurring.length > 0 && <div className="flex justify-center"><TextButton onClick={() => push('recurring')}>All Recurring Expenses</TextButton></div>}
      </div>
      </div>
      {bill.view}
      {adding && <RecurringSheet onClose={() => setAdding(false)} />}
    </Page>
  );
}

/** A plain month. Only days with a bill carry anything: its icon, or a tick once it's paid. */
function Calendar({ month, today, items, day, onDay }: { month: MonthKey; today: ISODate; items: Item[]; day: ISODate | null; onDay: (d: ISODate) => void }) {
  const { y, m } = parts(`${month}-01`);
  const before = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return (
    <div>
      <div aria-hidden className="grid grid-cols-7 pb-1 text-center text-[12px] text-second">{WEEK.map((w, i) => <span key={i}>{w}</span>)}</div>
      <div role="group" aria-label={monthLabel(month)} className="grid grid-cols-7 gap-y-0.5">
        {Array.from({ length: before }, (_, i) => <span key={i} />)}
        {Array.from({ length: daysInMonth(y, m) }, (_, i) => {
          const date = makeISO(y, m, i + 1), here = items.filter((d) => d.date === date), isToday = date === today;
          const number = <span className={`flex size-[1.6rem] items-center justify-center rounded-full tabular-nums ${isToday ? 'bg-label font-semibold text-bg' : here.length ? '' : 'text-second'}`}>{i + 1}</span>;
          const first = here.find((h) => h.part === 'overdue') ?? here.find((h) => h.part === 'upcoming') ?? here[0];
          if (!first) return <span key={date} aria-current={isToday ? 'date' : undefined} className="flex h-[calc(1.6rem+23px)] flex-col items-center pt-0.5">{number}</span>;
          return (
            <button key={date} type="button" aria-pressed={date === day} onClick={() => onDay(date)} aria-label={`${dayLabel(date, today)}: ${here.map((h) => `${h.name}, ${h.part}`).join('; ')}`}
              className={`mx-auto flex h-[calc(1.6rem+23px)] w-full max-w-[52px] flex-col items-center rounded-[16px] pt-0.5 transition-colors active:bg-fill ${date === day ? 'bg-fill' : ''}`}>
              {number}<span className={`text-[16px] ${COLOR[first.part]}`}>{first.part === 'paid' ? <IoCheckmark aria-hidden /> : <Glyph name={first.icon} />}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** "Mon 28 Dec, in 3 days", or how late it is. */
const whenText = (date: ISODate, today: ISODate) => { const n = diffDays(today, date); return n === 0 ? 'Due today' : n < 0 ? `${-n} ${n === -1 ? 'day' : 'days'} late` : `${dayLabel(date, today)}${n <= 31 ? `, ${n === 1 ? 'tomorrow' : `in ${n} days`}` : ''}`; };

const BillRow = ({ item: d }: { item: Item }) => (
  <div className="relative flex min-h-[62px] items-center gap-1 pr-4 not-last:after:absolute not-last:after:right-4 not-last:after:bottom-0 not-last:after:left-[66px] not-last:after:h-px not-last:after:origin-bottom not-last:after:scale-y-50 not-last:after:bg-line">
    <button type="button" onClick={d.open} className="flex min-h-[62px] min-w-0 flex-1 items-center gap-3 pl-4 text-left active:opacity-60">
      {d.well}
      <span className="min-w-0 flex-1"><span className="block truncate">{d.name}</span><span className={`block text-sub ${d.part === 'overdue' ? 'text-danger' : d.today ? 'text-warn' : 'text-second'}`}>{d.detail}</span></span>
      {d.amount !== null && <span className="tabular-nums">{formatINR(d.amount)}</span>}
    </button>
    {d.pay}
  </div>
);
/** Logs the payment as it usually is: the same amount and account, now. Undo takes it back. */
function PaidButton({ rule, first, today }: { rule: Recurring; first: ISODate; today: ISODate }) {
  const { add } = useUI();
  const next = nextOpen(rule) === first; // only the earliest open date can be settled with one tap, a later one goes through the form
  return (
    <button type="button" aria-label={`Mark ${rule.name} paid`} className="-mr-2 flex min-h-11 shrink-0 items-center px-2 text-sub font-medium whitespace-nowrap text-tint active:opacity-50"
      onClick={() => (next ? void saveExpense({ amount: rule.amount, categoryId: rule.categoryId, note: rule.name, mode: rule.mode, accountId: rule.accountId, date: today, time: clockTime(), shares: [], paidBy: null }, null, rule.id, [], true) : add({ bill: rule }))}>
      Mark Paid
    </button>
  );
}
