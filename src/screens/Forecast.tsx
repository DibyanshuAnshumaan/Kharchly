import { useState } from 'react';
import { IoTrendingUpOutline } from 'react-icons/io5';
import { endOfMonth, monthOf, shortDate } from '../lib/dates.ts';
import { forecast } from '../lib/forecast.ts';
import { budgetIn } from '../lib/leftover.ts';
import { formatINR } from '../lib/money.ts';
import { useStore } from '../lib/store.ts';
import { everyday } from '../lib/trips.ts';
import { Group, Row, Well } from '../ui/List.tsx';
import { DoneButton, Sheet, SheetBody } from '../ui/Sheet.tsx';

/** On Home: where the month is heading, once enough of it has passed to say. */
export function ForecastPart() {
  const { today, data } = useStore();
  const [open, setOpen] = useState(false);
  const f = forecast(everyday(data), data.recurring, today);
  if (!f) return null;
  const budget = budgetIn(data, monthOf(today))?.amount ?? null, gap = budget === null ? null : f.amount - budget, by = shortDate(endOfMonth(today), today);
  return (
    <section className="card mb-8 overflow-hidden rounded-[26px]" aria-label="Month forecast">
      <Row icon={<Well><IoTrendingUpOutline aria-hidden /></Well>} title={`At this pace, by ${by}`} value={<span className="font-semibold tabular-nums">{formatINR(f.amount)}</span>} onClick={() => setOpen(true)}
        subtitle={gap === null ? undefined : gap > 0 ? <span className="text-danger">{formatINR(gap)} over your budget</span> : gap === 0 ? 'Right on your budget' : `${formatINR(-gap)} under your budget`} />
      {open && (
        <Sheet title="Month Forecast" onClose={() => setOpen(false)} leading={<span />} trailing={<DoneButton />}>
          <SheetBody>
            <Group footer="A rough guess, rounded. It gets better as the month goes on. You can hide it under Personalise, Home screen.">
              <Row title="Spent so far" subtitle={f.once > 0 ? `${formatINR(f.once)} of it on large purchases, counted once` : undefined} value={<span className="tabular-nums">{formatINR(f.spent)}</span>} />
              <Row title={`${f.toCome} ${f.toCome === 1 ? 'day' : 'days'} to come`} subtitle={`${formatINR(Math.round(f.perDay / 100) * 100)} a day, like the days so far`} value={<span className="tabular-nums">{formatINR(Math.round((f.perDay * f.toCome) / 100) * 100)}</span>} />
              {f.bills > 0 && <Row title="Bills still due" value={<span className="tabular-nums">{formatINR(f.bills)}</span>} />}
              <Row title={<b className="font-semibold">By {by}</b>} value={<b className="font-semibold tabular-nums">about {formatINR(f.amount)}</b>} />
            </Group>
          </SheetBody>
        </Sheet>
      )}
    </section>
  );
}
