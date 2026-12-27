import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { IoCloseCircle, IoSearch } from 'react-icons/io5';
import { inMonth, total } from '../lib/budget.ts';
import { dayLabel, monthLabel } from '../lib/dates.ts';
import { latest } from '../lib/index.ts';
import { paidBack } from '../lib/people.ts';
import { useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { useReceipts } from '../lib/receipts.ts';
import { search, prepareSearch } from '../lib/search.ts';
import { getState, useStore } from '../lib/store.ts';
import type { Entry } from '../lib/types.ts';
import { EntryRow } from '../ui/EntryRow.tsx';
import { Empty } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { idle } from '../ui/idle.ts';
import { useUI } from '../ui/nav.ts';
import { MonthButtons } from './Home.tsx';

const CLIPPED = ' receipts'; // no category has an id like this
const FIRST = 16, STEP = 60; // rows drawn at once, and added as the end comes near

export function History() {
  const { today, data } = useStore();
  const { filter, setFilter } = useUI();
  const categories = useCategories();
  // The box shows each letter at once. The list follows when the phone has a moment, so typing never waits for it.
  const query = useDeferredValue(filter.query.trim().toLowerCase());
  const back = paidBack(data);
  const cost = (list: Entry[]) => total(list) - list.reduce((n, e) => n + (back.get(e.id) ?? 0), 0);
  const month = inMonth(data.entries, filter.month);
  // Only what has a receipt. Offered in months that have one.
  const receipts = useReceipts(), [clipped, setClipped] = useState(false);
  const some = clipped || (receipts.size > 0 && month.some((e) => receipts.has(e.id)));
  const matches = useMemo(() => latest(query ? search(data, query) : filter.categoryId || clipped ? month.filter((e) => (!filter.categoryId || e.categoryId === filter.categoryId) && (!clipped || receipts.has(e.id))) : month), [data, query, month, filter.categoryId, clipped, receipts]);
  // The words of years of expenses are put together a little at a time while nothing else happens, so the first letter typed doesn't wait for them.
  useEffect(() => { let n = 0; const stop = idle(function more() { if (prepareSearch(getState().data, n, 250)) { n += 250; return more; } return null; }); return stop; }, []);
  // The first screenful comes at once, so the tab opens without a wait. More follows as the person scrolls.
  const [shown, setShown] = useState(FIRST);
  const which = `${filter.month} ${filter.categoryId} ${query} ${clipped}`;
  const [of, setOf] = useState(which);
  if (of !== which) { setOf(which); setShown(FIRST); }
  const end = useRef<HTMLDivElement>(null);
  const more = matches.length > shown;
  useEffect(() => {
    if (!more || !end.current) return;
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) setShown((n) => n + STEP); }, { rootMargin: '900px 0px' });
    io.observe(end.current);
    return () => io.disconnect();
  }, [more, shown]);
  const days = new Map<string, Entry[]>();
  let until = shown; // a day is never cut in two, or its total would be wrong
  while (until < matches.length && matches[until]!.date === matches[until - 1]!.date) until++;
  for (const e of matches.slice(0, until)) { const day = days.get(e.date); if (day) day.push(e); else days.set(e.date, [e]); }
  const inUse = [...new Set(month.map((e) => e.categoryId))].map(categories.find).sort((a, b) => a.order - b.order);

  return (
    <Page title="History" trailing={query ? undefined : <MonthButtons month={filter.month} onChange={(m) => setFilter({ month: m, categoryId: null })} />}>
      <label className="mb-3 flex h-11 items-center gap-2 rounded-full bg-fill px-4 focus-within:outline-2 focus-within:outline-tint">
        <IoSearch className="shrink-0 text-[19px] text-second" aria-hidden />
        <input type="text" inputMode="search" enterKeyHint="search" value={filter.query} onChange={(e: any) => setFilter({ query: e.target.value })} onKeyDown={(e: any) => { if (e.key === 'Enter') e.target.blur(); }}
          placeholder="Search all expenses" aria-label="Search all expenses" autoComplete="off" className="min-w-0 flex-1 bg-transparent outline-none" />
        {filter.query && <button type="button" aria-label="Clear search" onClick={() => setFilter({ query: '' })} className="-mr-3 flex size-11 items-center justify-center text-[19px] text-second"><IoCloseCircle aria-hidden /></button>}
      </label>

      {!query && (inUse.length > 1 || some) && (
        <div role="group" aria-label="Filter by category" className="no-bar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4">
          {[{ id: null as string | null, name: 'All' }, ...(some ? [{ id: CLIPPED as string | null, name: 'Receipts' }] : []), ...inUse].map((c) => {
            const on = c.id === CLIPPED ? clipped : c.id === null ? filter.categoryId === null && !clipped : filter.categoryId === c.id;
            return (
              <button key={c.id ?? 'all'} type="button" aria-pressed={on} onClick={() => { if (c.id === CLIPPED) { setClipped(!clipped); return; } if (c.id === null) setClipped(false); setFilter({ categoryId: on ? null : c.id }); }} className="flex min-h-11 shrink-0 items-center active:opacity-60">
                <span className={`flex h-9 items-center rounded-full px-4 text-sub transition-colors duration-200 ${on ? 'lens font-medium' : 'text-second'}`}>{c.name}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mb-5 flex items-baseline justify-between gap-3 px-1" aria-live="polite">
        <h2 className="text-body font-semibold">{query ? `${matches.length} ${matches.length === 1 ? 'result' : 'results'}` : monthLabel(filter.month)}</h2>
        {matches.length > 0 && <span className="text-body font-semibold tabular-nums">{formatINR(cost(matches))}</span>}
      </div>

      {[...days].map(([date, rows]) => (
        <section key={date} className="day mb-5" style={{ containIntrinsicBlockSize: `auto ${rows.length * 60 + 26}px` }}>
          <div className="flex items-baseline justify-between px-4 pb-1.5 text-sub text-second">
            <h3 className="font-semibold">{dayLabel(date, today)}</h3><span className="tabular-nums">{formatINR(cost(rows))}</span>
          </div>
          <div className="card overflow-hidden rounded-[26px]">{rows.map((e) => <EntryRow key={e.id} entry={e} data={data} />)}</div>
        </section>
      ))}
      {more && <div ref={end} aria-hidden className="h-px" />}
      {matches.length === 0 && (query
        ? <Empty icon="receipt" title="No matches">Try a note, category, account or amount.</Empty>
        : <Empty icon="receipt" title="No expenses">{clipped ? 'Nothing with a receipt here this month.' : filter.categoryId ? 'Nothing in this category this month.' : 'Expenses you add will show up here.'}</Empty>)}
    </Page>
  );
}
