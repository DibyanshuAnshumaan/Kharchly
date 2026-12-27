import { useState } from 'react';
import { byCategory, inMonth, total } from '../lib/budget.ts';
import { diffDays, monthLabel, monthName, monthOf, shiftMonth, type MonthKey } from '../lib/dates.ts';
import { byMode, changes, compare, daily, monthly, slices } from '../lib/insights.ts';
import { firstMonth } from '../lib/index.ts';
import { bgOf, useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { costs } from '../lib/people.ts';
import { useStore } from '../lib/store.ts';
import { modeLabel } from '../lib/types.ts';
import { EntryRow } from '../ui/EntryRow.tsx';
import { DayBars, MonthBars, Ring } from '../ui/Graphs.tsx';
import { Empty, Row } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { TextButton } from '../ui/Sheet.tsx';
import { useWide } from '../ui/media.ts';
import { useUI } from '../ui/nav.ts';
import { MonthButtons, Section } from './Home.tsx';

export function Insights() {
  const { today, data } = useStore();
  const { inHistory } = useUI(), wide = useWide();
  const { find } = useCategories();
  const now = monthOf(today);
  const [picked, setPicked] = useState<MonthKey | null>(null);
  const month = picked && picked < now ? picked : now;
  const [more, setMore] = useState(false);
  const pick = (m: MonthKey) => setPicked(m === now ? null : m);
  const all = costs(data); // after what friends have paid back
  const entries = inMonth(all, month);
  const spent = total(entries);
  const days = daily(all, month);
  const through = month === now ? diffDays(`${month}-01`, today) + 1 : days.length;
  const against = compare(all, month, today);
  const first = firstMonth(data.entries, now);
  const last = month < shiftMonth(now, -5) ? shiftMonth(month, 5) : now;
  const cost = new Map(entries.map((e) => [e.id, e.amount]));
  const biggest = inMonth(data.entries, month).filter((e) => cost.get(e.id)).sort((a, b) => cost.get(b.id)! - cost.get(a.id)!).slice(0, 5);
  const modes = byMode(entries);
  const parts = spent ? slices(entries) : [];
  const title = month.slice(0, 4) === today.slice(0, 4) ? monthName(month) : monthLabel(month);
  const was = new Map(changes(all, month, today).map((c) => [c.categoryId, c.before]));

  return (
    <Page wide title="Insights" trailing={<MonthButtons month={month} onChange={pick} />}>
      <div className="wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-8">
      {spent > 0 && (
        <div key={`c${month}`}>
          <Ring slices={parts} total={spent} label={`Spent in ${title}`} />
          {against && <Against {...against} month={month} />}
          <section className="card mb-8 overflow-hidden rounded-[26px]">
            {byCategory(entries).map(({ categoryId, amount }) => {
              const c = find(categoryId), before = was.get(categoryId), gap = before === undefined ? 0 : amount - before, share = (amount / spent) * 100;
              const detail = [share < 1 ? 'Under 1%' : `${Math.round(share)}%`, !against || gap === 0 ? null : `${formatINR(Math.abs(gap))} ${gap > 0 ? 'more' : 'less'}`].filter(Boolean).join(' · ');
              return <Row key={categoryId} icon={<span aria-hidden className={`mx-1 size-2.5 shrink-0 rounded-full ${bgOf[c.color]}`} />} dot title={c.name} subtitle={detail} value={<span className="tabular-nums">{formatINR(amount)}</span>} onClick={() => inHistory({ month, categoryId })} />;
            })}
          </section>
        </div>
      )}
      <div>
      {data.entries.length > 0 && <Section title="Six months"><MonthBars rows={monthly(all, last)} month={month} first={first} onPick={pick} /></Section>}
      {spent > 0 && !more && !wide && <div className="flex justify-center"><TextButton onClick={() => setMore(true)}>Show More</TextButton></div>}
      {spent > 0 && (more || wide) && (
        <>
          <Section title="Day by day" key={`d${month}`}><DayBars days={days} month={month} through={through} /></Section>
          <Section title="How you paid">{modes.map((m) => <Row key={m.mode ?? 'friend'} title={m.mode === null ? 'Paid by friends' : modeLabel(m.mode)} value={<span className="tabular-nums">{formatINR(m.amount)}</span>} />)}</Section>
          <Section title="Biggest expenses">{biggest.map((e) => <EntryRow key={e.id} entry={e} data={data} dated />)}</Section>
        </>
      )}
      </div>
      </div>
      {spent === 0 && <Empty icon="receipt" title={month === now ? 'No expenses this month' : `Nothing spent in ${title}`}>{month === now && 'Tap + to add one, and the graphs start here.'}</Empty>}
    </Page>
  );
}
function Against({ now, before, until, month }: { now: number; before: number; until: string | null; month: MonthKey }) {
  const gap = now - before;
  const when = `${until ? 'this time in' : 'in'} ${monthName(shiftMonth(month, -1))}`;
  return <p className="-mt-2 mb-7 text-center text-sub text-second">{gap === 0 ? `The same as ${when}` : `${formatINR(Math.abs(gap))} ${gap > 0 ? 'more' : 'less'} than ${when}`}</p>;
}
