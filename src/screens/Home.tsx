import { useState } from 'react';
import { IoChevronBack, IoChevronForward, IoInformationCircleOutline, IoSettingsOutline, IoWarning } from 'react-icons/io5';
import { billsDue, statusOf } from '../lib/bills.ts';
import { budgetFor, inMonth, limitsIn, safeToSpend, total, type Limit, type SafeToSpend } from '../lib/budget.ts';
import { dayLabel, endOfMonth, monthLabel, monthName, monthOf, shiftMonth, shortDate, type MonthKey } from '../lib/dates.ts';
import { newestFirst } from '../lib/entries.ts';
import { costs } from '../lib/people.ts';
import { useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { useStore } from '../lib/store.ts';
import { CategoryChart } from '../ui/Chart.tsx';
import { EntryRow } from '../ui/EntryRow.tsx';
import { Badge, BigButton, Empty, Group, Meter, Row, StateLabel } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { DoneButton, RoundButton, Sheet, SheetBody, TextButton } from '../ui/Sheet.tsx';
import { useUI } from '../ui/nav.ts';
import { useBill } from './Bills.tsx';
import { CloudNotice } from './Cloud.tsx';
import { BudgetSheet } from './Settings.tsx';

export function MonthButtons({ month, onChange }: { month: MonthKey; onChange: (m: MonthKey) => void }) {
  const { today, data } = useStore();
  const now = monthOf(today);
  const first = data.entries.reduce((m, e) => (monthOf(e.date) < m ? monthOf(e.date) : m), now);
  const cls = 'flex size-11 items-center justify-center rounded-full text-[21px] active:opacity-40 disabled:opacity-30';
  return (
    <div className="glass-flat flex rounded-full px-0.5">
      <button type="button" className={cls} disabled={month <= first} aria-label={`Show ${monthLabel(shiftMonth(month, -1))}`} onClick={() => onChange(shiftMonth(month, -1))}><IoChevronBack aria-hidden /></button>
      <button type="button" className={cls} disabled={month >= now} aria-label={`Show ${monthLabel(shiftMonth(month, 1))}`} onClick={() => onChange(shiftMonth(month, 1))}><IoChevronForward aria-hidden /></button>
    </div>
  );
}

export function Home() {
  const { today, data } = useStore();
  const { goTab, push, setFilter } = useUI();
  const { find } = useCategories();
  const now = monthOf(today);
  const [picked, setPicked] = useState<MonthKey | null>(null);
  const month = picked && picked < now ? picked : now;
  const current = month === now;
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [mathOpen, setMathOpen] = useState(false);
  const all = costs(data); // after what friends have paid back
  const entries = inMonth(all, month);
  const recorded = inMonth(data.entries, month);
  const spent = total(entries);
  const budget = budgetFor(data.settings.budgets, month);
  const safe = budget !== null && current ? safeToSpend(budget, all, data.recurring, today, data.settings.holdBills) : null;
  const bills = current ? billsDue(data.recurring, today, endOfMonth(today)) : [];
  const bill = useBill();
  const limits = limitsIn(data.categories, entries, month);
  const inHistory = (categoryId: string) => { setFilter({ month, categoryId, query: '' }); goTab('history'); };
  const recent = newestFirst(recorded).slice(0, 5);
  const title = month.slice(0, 4) === today.slice(0, 4) ? monthName(month) : monthLabel(month);

  return (
    <Page title={title} trailing={<div className="flex gap-2"><MonthButtons month={month} onChange={(m) => setPicked(m === now ? null : m)} /><RoundButton label="Settings" onClick={() => push('settings')}><IoSettingsOutline className="text-[21px]" aria-hidden /></RoundButton></div>}>
      <CloudNotice />
      <section key={month} className="mb-7 rounded-[28px] bg-cell p-5">
        {safe ? <Hero safe={safe} today={today} onMath={() => setMathOpen(true)} /> : (
          <>
            <h2 className="text-sub text-second">Spent in {monthName(month)}</h2>
            <BigAmount value={spent} />
            {budget !== null ? (
              <>
                <p className="mt-1.5 text-sub text-second">{budget >= spent ? `${formatINR(budget - spent)} left of your ${formatINR(budget)} budget` : `${formatINR(spent - budget)} over your ${formatINR(budget)} budget`}</p>
                <BudgetBar budget={budget} spent={spent} held={0} />
              </>
            ) : current ? (
              <>
                <p className="mt-2 mb-4 text-sub text-second">Set a monthly budget to see how much you can safely spend each day.</p>
                <BigButton onClick={() => setBudgetOpen(true)}>Set Monthly Budget</BigButton>
              </>
            ) : <p className="mt-1.5 text-sub text-second">No budget was set for this month.</p>}
          </>
        )}
      </section>

      {bills.length > 0 && (
        <Section title="Still due this month" action={<TextButton onClick={() => push('recurring')}>Manage</TextButton>}>
          {bills.map(({ rule, date, more }) => {
            const c = find(rule.categoryId);
            const { state } = statusOf(rule, data.entries, today);
            return (
              <Row key={rule.id} icon={<Badge icon={c.icon} color={c.color} />} title={rule.name} value={formatINR(rule.amount)} onClick={() => bill.show(rule)} chevron
                subtitle={<>{state === 'overdue' || state === 'today' ? <><StateLabel state={state} />{state === 'overdue' && ` since ${shortDate(date, today)}`}</> : `Due ${shortDate(date, today)}`}{more > 0 && `, and ${more} more`}</>} />
            );
          })}
        </Section>
      )}
      {limits.length > 0 && (
        <Section title="Limits" key={`l${month}`} action={current ? <TextButton onClick={() => push('categories')}>Manage</TextButton> : undefined}><Limits limits={limits} onPick={inHistory} /></Section>
      )}
      {entries.length > 0 && <Section title="Spending by category" key={`c${month}`}><CategoryChart entries={entries} onPick={inHistory} /></Section>}
      {current && recent.length > 0 && (
        <Section title="Recent" action={<TextButton onClick={() => { setFilter({ month: now, categoryId: null, query: '' }); goTab('history'); }}>See All</TextButton>}>
          {recent.map((e) => <EntryRow key={e.id} entry={e} />)}
        </Section>
      )}
      {entries.length === 0 && <Empty icon="receipt" title={current ? 'No expenses this month' : 'Nothing spent'}>{current ? 'Tap + to add your first one.' : `There are no expenses in ${monthLabel(month)}.`}</Empty>}

      {bill.view}
      {budgetOpen && <BudgetSheet onClose={() => setBudgetOpen(false)} />}
      {mathOpen && safe && <MathSheet safe={safe} today={today} onClose={() => setMathOpen(false)} onBudget={() => setBudgetOpen(true)} />}
    </Page>
  );
}

export function Section({ title, action, children }: { title: string; action?: any; children: any }) {
  return (
    <section className="mb-7">
      <div className="flex min-h-11 items-center justify-between pr-0 pl-1"><h2 className="text-section font-bold">{title}</h2>{action}</div>
      <div className="overflow-hidden rounded-[24px] bg-cell">{children}</div>
    </section>
  );
}

function Limits({ limits, onPick }: { limits: Limit[]; onPick: (categoryId: string) => void }) {
  return limits.map(({ category: c, limit, spent, left, percent, state }) => (
    <Row key={c.id} icon={<Badge icon={c.icon} color={c.color} />} onClick={() => onPick(c.id)} label={`${c.name}, ${formatINR(spent)} of ${formatINR(limit)}. ${left < 0 ? `${formatINR(-left)} over` : `${formatINR(left)} left`}. Show in History`}
      title={<span className="flex items-baseline justify-between gap-2"><span className="min-w-0 truncate">{c.name}</span><span className="shrink-0 tabular-nums">{formatINR(spent)} <span className="text-sub text-second">of {formatINR(limit)}</span></span></span>}>
      <span className="my-1.5 block"><Meter percent={percent} tone={state} label={`${percent}% used`} /></span>
      <span className={`flex items-center gap-1 text-sub ${state === 'over' ? 'font-medium text-danger' : state === 'near' ? 'font-medium text-warn' : 'text-second'}`}>{state !== 'fine' && <IoWarning className="shrink-0 text-[15px]" aria-hidden />}{left < 0 ? `${formatINR(-left)} over` : `${formatINR(left)} left`}</span>
    </Row>
  ));
}

/** As large as it can be without running off the card. */
export function BigAmount({ value, danger }: { value: number; danger?: boolean }) {
  const text = formatINR(value);
  return (
    <div className="@container mt-1">
      <p className={`leading-[1.08] font-bold tracking-tight whitespace-nowrap ${danger ? 'text-danger' : ''}`} style={{ fontSize: `min(3.4rem, ${(100 / (text.length * 0.63)).toFixed(1)}cqw)` }}>{text}</p>
    </div>
  );
}

function Hero({ safe, today, onMath }: { safe: SafeToSpend; today: string; onMath: () => void }) {
  const over = safe.available < 0;
  const days = safe.daysLeft === 1 ? 'for today, the last day of the month' : `a day for ${safe.daysLeft} days, counting today`;
  return (
    <>
      <div className="flex items-start justify-between">
        <h2 className="text-sub text-second">Safe to spend</h2>
        <button type="button" onClick={onMath} aria-label="How this is worked out" className="-m-3 flex size-11 items-center justify-center text-[22px] text-second active:opacity-40"><IoInformationCircleOutline aria-hidden /></button>
      </div>
      <BigAmount value={safe.perDay} danger={over} />
      <p className="mt-1 text-sub text-second">{over ? (safe.budgetLeft < 0 ? `You're ${formatINR(-safe.budgetLeft)} over budget` : `Bills still due are ${formatINR(-safe.available)} more than what's left`) : days}</p>
      <BudgetBar budget={safe.budget} spent={safe.spent} held={safe.held} />
      <dl className="mt-3 flex flex-wrap gap-x-7 gap-y-2.5">
        <Stat label="Spent" value={safe.spent} dot={over && safe.budgetLeft < 0 ? 'bg-danger' : 'bg-tint'} />
        {safe.held > 0 && <Stat label="Bills due" value={safe.held} dot="bg-tintsoft" />}
        <Stat label="Budget left" value={safe.budgetLeft} dot="bg-fill2" />
      </dl>
      <p className="sr-only">Until {shortDate(endOfMonth(today), today)}</p>
    </>
  );
}
const Stat = ({ label, value, dot }: { label: string; value: number; dot: string }) => (
  <div>
    <dt className="flex items-center gap-1.5 text-foot text-second"><span className={`size-2 rounded-full ${dot}`} />{label}</dt>
    <dd className="font-semibold">{formatINR(value)}</dd>
  </div>
);

function BudgetBar({ budget, spent, held }: { budget: number; spent: number; held: number }) {
  const whole = Math.max(budget, spent + held, 1);
  const label = `${formatINR(spent)} spent${held ? `, ${formatINR(held)} in bills still due` : ''}, of a ${formatINR(budget)} budget`;
  return (
    <div role="img" aria-label={label} className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full">
      {spent > 0 && <span className={`min-w-1.5 ${spent > budget ? 'bg-danger' : 'bg-tint'}`} style={{ width: `${(spent / whole) * 100}%` }} />}
      {held > 0 && <span className="min-w-1.5 bg-tintsoft" style={{ width: `${(held / whole) * 100}%` }} />}
      <span className="flex-1 bg-fill" />
    </div>
  );
}

function MathSheet({ safe, today, onClose, onBudget }: { safe: SafeToSpend; today: string; onClose: () => void; onBudget: () => void }) {
  return (
    <Sheet title="Safe to Spend" onClose={onClose} leading={<span />} trailing={<DoneButton />}>
      <SheetBody>
        <Group>
          <Row title="Monthly budget" value={formatINR(safe.budget)} onClick={onBudget} chevron />
          <Row title="Spent so far" value={formatINR(-safe.spent)} />
          {safe.held > 0 && <Row title="Bills still due this month" value={formatINR(-safe.held)} />}
          <Row title={<b className="font-semibold">Left to spend</b>} value={<b className="font-semibold">{formatINR(safe.available)}</b>} />
        </Group>
        {safe.held > 0 && (
          <Group title="Bills held back">
            {safe.bills.map(({ rule, date }) => <Row key={rule.id + date} title={rule.name} subtitle={dayLabel(date, today)} value={formatINR(rule.amount)} />)}
          </Group>
        )}
        <Group footer={safe.available > 0 ? 'Rounded down to a whole rupee.' : 'Nothing is left to spend this month, so this shows ₹0.'}>
          <Row title="Days left, counting today" value={`÷ ${safe.daysLeft}`} />
          <Row title={<b className="font-semibold">Safe to spend per day</b>} value={<b className="font-semibold">{formatINR(safe.perDay)}</b>} />
        </Group>
      </SheetBody>
    </Sheet>
  );
}
