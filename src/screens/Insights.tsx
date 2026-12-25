import { useState } from 'react';
import { IoArrowDown, IoArrowUp } from 'react-icons/io5';
import { inMonth, total } from '../lib/budget.ts';
import { diffDays, monthLabel, monthName, monthOf, shiftMonth, shortDate, type MonthKey } from '../lib/dates.ts';
import { byMode, compare, daily, monthly, slices } from '../lib/insights.ts';
import { useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { costs } from '../lib/people.ts';
import { useStore } from '../lib/store.ts';
import { modeLabel } from '../lib/types.ts';
import { EntryRow } from '../ui/EntryRow.tsx';
import { DayBars, MonthBars, Pie } from '../ui/Graphs.tsx';
import { Badge, Empty, Row } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { Glyph } from '../ui/icons.tsx';
import { useUI } from '../ui/nav.ts';
import { BigAmount, MonthButtons, Section } from './Home.tsx';

export function Insights() {
  const { today, data } = useStore();
  const { setFilter, goTab } = useUI();
  const { find } = useCategories();
  const now = monthOf(today);
  const [picked, setPicked] = useState<MonthKey | null>(null);
  const month = picked && picked < now ? picked : now;
  const pick = (m: MonthKey) => setPicked(m === now ? null : m);
  const all = costs(data); // after what friends have paid back
  const entries = inMonth(all, month);
  const spent = total(entries);
  const days = daily(all, month);
  const through = month === now ? diffDays(`${month}-01`, today) + 1 : days.length;
  const against = compare(all, month, today);
  const first = data.entries.reduce((m, e) => (monthOf(e.date) < m ? monthOf(e.date) : m), now);
  const last = month < shiftMonth(now, -5) ? shiftMonth(month, 5) : now;
  const cost = new Map(entries.map((e) => [e.id, e.amount]));
  const biggest = inMonth(data.entries, month).filter((e) => cost.get(e.id)).sort((a, b) => cost.get(b.id)! - cost.get(a.id)!).slice(0, 5);
  const modes = byMode(entries);
  const parts = spent ? slices(entries) : [];
  const title = month.slice(0, 4) === today.slice(0, 4) ? monthName(month) : monthLabel(month);

  return (
    <Page title="Insights" trailing={<MonthButtons month={month} onChange={pick} />}>
      <section key={month} className="mb-7 rounded-[28px] bg-cell p-5">
        <h2 className="text-sub text-second">Spent in {title}</h2>
        <BigAmount value={spent} />
        {against && <Against {...against} month={month} />}
      </section>
      {spent > 0 && (
        <>
          <Section title="Where it went" key={`p${month}`}>
            <div className="px-4 pt-5 pb-3"><Pie slices={parts} total={spent} /></div>
            {parts.map((s) => {
              const c = s.categoryId === null ? null : find(s.categoryId);
              const share = <span className="text-second">{s.share < 0.01 ? 'Under 1%' : `${Math.round(s.share * 100)}%`}</span>;
              const value = <span className="tabular-nums"><span className="mr-3 text-sub">{share}</span>{formatINR(s.amount)}</span>;
              return c ? <Row key={c.id} icon={<Badge icon={c.icon} color={c.color} />} title={c.name} value={value} onClick={() => { setFilter({ month, categoryId: s.categoryId, query: '' }); goTab('history'); }} chevron />
                : <Row key="rest" icon={<span className="flex size-[38px] shrink-0 items-center justify-center rounded-full bg-second text-[19px] text-cell"><Glyph name="pricetag" /></span>} title="Everything else" value={value} />;
            })}
          </Section>
          <Section title="Day by day" key={`d${month}`}><DayBars days={days} month={month} through={through} /></Section>
        </>
      )}
      {data.entries.length > 0 && <Section title="Six months"><MonthBars rows={monthly(all, last)} month={month} first={first} onPick={pick} /></Section>}
      {biggest.length > 0 && <Section title="Biggest expenses">{biggest.map((e) => <EntryRow key={e.id} entry={e} dated />)}</Section>}
      {modes.length > 0 && (
        <Section title="How you paid">
          {modes.map(({ mode, amount }) => (
            <Row key={mode} title={<span className="flex items-baseline justify-between gap-2"><span>{modeLabel(mode)}</span><span className="tabular-nums">{formatINR(amount)}</span></span>}>
              <span aria-hidden className="mt-1.5 mb-1 block h-2 rounded-full bg-fill"><span className="block h-full min-w-2 rounded-full bg-tint" style={{ width: `${(amount / spent) * 100}%` }} /></span>
            </Row>
          ))}
        </Section>
      )}
      {spent === 0 && <Empty icon="receipt" title={month === now ? 'No expenses this month' : 'Nothing spent'}>{month === now ? 'Tap + to add one, and the graphs start here.' : `There are no expenses in ${monthLabel(month)}.`}</Empty>}
    </Page>
  );
}

function Against({ now, before, until, month }: { now: number; before: number; until: string | null; month: MonthKey }) {
  const gap = now - before;
  const prev = shiftMonth(month, -1);
  const when = until ? `by ${shortDate(until, `${month}-01`)}` : `in ${monthName(prev)}`;
  if (gap === 0) return <p className="mt-1.5 text-sub text-second">The same as {when}</p>;
  const Icon = gap > 0 ? IoArrowUp : IoArrowDown;
  return (
    <p className="mt-1.5 flex items-center gap-1.5 text-sub text-second">
      <Icon className={`shrink-0 text-[17px] ${gap > 0 ? 'text-warn' : 'text-good'}`} aria-hidden />
      <span><span className="font-semibold text-label">{formatINR(Math.abs(gap))} {gap > 0 ? 'more' : 'less'}</span> than {when} ({formatINR(before)})</span>
    </p>
  );
}
