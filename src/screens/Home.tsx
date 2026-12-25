import { useState } from 'react';
import { IoChevronBack, IoChevronForward, IoInformationCircleOutline, IoSettingsOutline, IoWarning } from 'react-icons/io5';
import { billsDue } from '../lib/bills.ts';
import { budgetFor, inMonth, limitsIn, safeToSpend, total, type Limit, type SafeToSpend } from '../lib/budget.ts';
import { cardBillsIn } from '../lib/cards.ts';
import { dayLabel, diffDays, endOfMonth, monthLabel, monthName, monthOf, shiftMonth, shortDate, type MonthKey } from '../lib/dates.ts';
import { newestFirst } from '../lib/entries.ts';
import { costs } from '../lib/people.ts';
import { useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { useStore } from '../lib/store.ts';
import { EntryRow } from '../ui/EntryRow.tsx';
import { BigAmount, Tube } from '../ui/Figures.tsx';
import { Badge, BigButton, Empty, Group, Meter, Row, Well } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { DoneButton, RoundButton, Sheet, SheetBody, TextButton } from '../ui/Sheet.tsx';
import { SpendChart } from '../ui/SpendChart.tsx';
import { Glyph } from '../ui/icons.tsx';
import { useUI } from '../ui/nav.ts';
import { useBill } from './Bills.tsx';
import { CloudNotice } from './Cloud.tsx';
import { BudgetSheet } from './Settings.tsx';

/** Steps through the months. Goes no further than this month unless `last` says so. */
export function MonthButtons({ month, onChange, last }: { month: MonthKey; onChange: (m: MonthKey) => void; last?: MonthKey }) {
  const { today, data } = useStore();
  const now = monthOf(today);
  const first = data.entries.reduce((m, e) => (monthOf(e.date) < m ? monthOf(e.date) : m), now);
  const cls = 'flex size-11 items-center justify-center rounded-full text-[20px] active:opacity-40 disabled:opacity-30';
  return (
    <div className="glass-flat relative flex rounded-full">
      <button type="button" className={cls} disabled={month <= first} aria-label={`Show ${monthLabel(shiftMonth(month, -1))}`} onClick={() => onChange(shiftMonth(month, -1))}><IoChevronBack aria-hidden /></button>
      <button type="button" className={cls} disabled={month >= (last ?? now)} aria-label={`Show ${monthLabel(shiftMonth(month, 1))}`} onClick={() => onChange(shiftMonth(month, 1))}><IoChevronForward aria-hidden /></button>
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
  const cards = current ? cardBillsIn(now, data, today).filter((c) => c.state !== 'paid' && diffDays(today, c.date) <= 7) : [];
  const bill = useBill();
  // Only what needs a look: late first, then the soonest.
  const next = [
    ...cards.map((c) => ({ key: c.account.id, icon: <Well><Glyph name="card" /></Well>, name: `${c.account.name} bill`, date: c.date, amount: c.left, late: c.state === 'overdue', open: () => push(`place-${encodeURIComponent(c.account.id)}`) })),
    ...bills.map((b) => { const c = find(b.rule.categoryId); return { key: b.rule.id, icon: <Badge icon={c.icon} color={c.color} />, name: b.rule.name, date: b.date, amount: b.rule.amount as number | null, late: b.overdue, open: () => bill.show(b.rule) }; }),
  ].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 3);
  const limits = limitsIn(data.categories, entries, month).filter((l) => l.state !== 'fine');
  const inHistory = (categoryId: string) => { setFilter({ month, categoryId, query: '' }); goTab('history'); };
  const recent = newestFirst(recorded).slice(0, 4);
  const title = month.slice(0, 4) === today.slice(0, 4) ? monthName(month) : monthLabel(month);
  // The light behind the page follows the budget: calm, close to the end, or past it.
  const mood = budget === null ? undefined : (safe ? safe.available < 0 : spent > budget) ? 'over' : safe && (safe.spent + safe.held) * 100 >= budget * 90 ? 'near' : undefined;

  return (
    <Page title={title} mood={mood} trailing={<div className="flex gap-2"><MonthButtons month={month} onChange={(m) => setPicked(m === now ? null : m)} /><RoundButton label="Settings" onClick={() => push('settings')}><IoSettingsOutline className="text-[21px]" aria-hidden /></RoundButton></div>}>
      <CloudNotice />
      <section key={month} className="mb-8 px-1">
        {safe ? <Hero safe={safe} onMath={() => setMathOpen(true)} /> : (
          <>
            <h2 className="text-sub font-medium text-second">Spent in {monthName(month)}</h2>
            <BigAmount value={spent} />
            {budget !== null ? (
              <>
                <p className="mt-1.5 mb-4 text-sub text-second">{budget >= spent ? `${formatINR(budget - spent)} left of your ${formatINR(budget)} budget` : `${formatINR(spent - budget)} over your ${formatINR(budget)} budget`}</p>
                <BudgetTube budget={budget} spent={spent} held={0} />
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

      {entries.length > 0 && <SpendChart key={`g${month}`} entries={all} month={month} today={today} />}

      {next.length > 0 && (
        <Section title="Still due this month" action={<TextButton onClick={() => goTab('bills')}>See All</TextButton>}>
          {next.map((d) => <Row key={d.key} icon={d.icon} title={d.name} subtitle={<span className={d.late ? 'text-danger' : ''}>{d.late ? `Overdue since ${shortDate(d.date, today)}` : d.date === today ? 'Due today' : `Due ${shortDate(d.date, today)}`}</span>} value={d.amount === null ? undefined : <span className="tabular-nums">{formatINR(d.amount)}</span>} onClick={d.open} />)}
        </Section>
      )}
      {limits.length > 0 && <Section title="Limits" key={`l${month}`} action={current ? <TextButton onClick={() => push('categories')}>Manage</TextButton> : undefined}><Limits limits={limits} onPick={inHistory} /></Section>}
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
    <section className="mb-8">
      <SectionHead title={title} action={action} />
      <div className="card overflow-hidden rounded-[26px]">{children}</div>
    </section>
  );
}
export const SectionHead = ({ title, action }: { title: string; action?: any }) => (
  <div className="flex min-h-11 items-center justify-between pl-1"><h2 className="text-body font-semibold">{title}</h2>{action}</div>
);

function Limits({ limits, onPick }: { limits: Limit[]; onPick: (categoryId: string) => void }) {
  return limits.map(({ category: c, limit, spent, left, percent, state }) => (
    <Row key={c.id} icon={<Badge icon={c.icon} color={c.color} />} onClick={() => onPick(c.id)} label={`${c.name}, ${formatINR(spent)} of ${formatINR(limit)}. ${left < 0 ? `${formatINR(-left)} over` : `${formatINR(left)} left`}. Show in History`}
      title={<span className="flex items-baseline justify-between gap-2"><span className="min-w-0 truncate">{c.name}</span><span className="shrink-0 tabular-nums">{formatINR(spent)} <span className="text-sub text-second">of {formatINR(limit)}</span></span></span>}>
      <span className="my-1.5 block"><Meter percent={percent} tone={state} label={`${percent}% used`} /></span>
      <span className={`flex items-center gap-1 text-sub ${state === 'over' ? 'font-medium text-danger' : state === 'near' ? 'font-medium text-warn' : 'text-second'}`}>{state !== 'fine' && <IoWarning className="shrink-0 text-[15px]" aria-hidden />}{left < 0 ? `${formatINR(-left)} over` : `${formatINR(left)} left`}</span>
    </Row>
  ));
}

function Hero({ safe, onMath }: { safe: SafeToSpend; onMath: () => void }) {
  const over = safe.available < 0;
  const after = safe.daysLeft === 1 ? 'on the last day of the month' : `with ${safe.daysLeft} days to go`;
  return (
    <>
      <div className="flex items-center gap-1">
        <h2 className="text-sub font-medium text-second">Safe to spend today</h2>
        <button type="button" onClick={onMath} aria-label="How this is worked out" className="-my-3 flex size-11 -translate-x-1.5 items-center justify-center text-[19px] text-second active:opacity-40"><IoInformationCircleOutline aria-hidden /></button>
      </div>
      <BigAmount value={safe.perDay} danger={over} />
      <p className="mt-1.5 mb-4 text-sub text-second">{over ? (safe.budgetLeft < 0 ? `You're ${formatINR(-safe.budgetLeft)} over your ${formatINR(safe.budget)} budget` : `Bills still due are ${formatINR(-safe.available)} more than what's left`) : `${formatINR(safe.budgetLeft)} left of ${formatINR(safe.budget)}, ${after}`}</p>
      <BudgetTube budget={safe.budget} spent={safe.spent} held={safe.held} />
    </>
  );
}
const BudgetTube = ({ budget, spent, held }: { budget: number; spent: number; held: number }) => (
  <Tube whole={Math.max(budget, spent + held)} label={`${formatINR(spent)} spent${held ? `, ${formatINR(held)} in bills still due` : ''}, of a ${formatINR(budget)} budget`}
    parts={[{ amount: spent, cls: spent > budget ? 'bg-danger' : 'bg-pri' }, { amount: held, cls: 'bg-amber' }]} />
);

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
