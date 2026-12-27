import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { IoClose, IoCloseCircle, IoOptionsOutline, IoSearch } from 'react-icons/io5';
import { byCategory, inMonth, total } from '../lib/budget.ts';
import { dayLabel, monthLabel } from '../lib/dates.ts';
import { latest } from '../lib/index.ts';
import { paidBack } from '../lib/people.ts';
import { bgOf, useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { useReceipts } from '../lib/receipts.ts';
import { choices, isWide, narrow, search, prepareSearch, WIDE } from '../lib/search.ts';
import { getState, useStore } from '../lib/store.ts';
import type { Entry } from '../lib/types.ts';
import { EntryRow } from '../ui/EntryRow.tsx';
import { Empty, Row } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { idle } from '../ui/idle.ts';
import { useWide } from '../ui/media.ts';
import { useUI } from '../ui/nav.ts';
import { FilterSheet } from './Filters.tsx';
import { MonthButtons } from './Home.tsx';
import { usePlaces } from './Money.tsx';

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
  const { more: wanted, all } = filter, places = usePlaces(), wide = useWide();
  const [filtering, setFiltering] = useState(false);
  // What the month, the months or the search hold, before a category or the receipts are chosen.
  const month = useMemo(() => narrow(query ? search(data, query) : all ? data.entries : inMonth(data.entries, filter.month), wanted), [data, query, all, filter.month, wanted]);
  const chips = choices(wanted, { place: places.name, trip: (id) => data.settings.trips.find((t) => t.id === id)?.name ?? 'Trip', money: formatINR });
  const free = query || all; // not held to one month
  // Only what has a receipt. Offered in months that have one.
  const receipts = useReceipts(), [clipped, setClipped] = useState(false);
  const some = clipped || (receipts.size > 0 && month.some((e) => receipts.has(e.id)));
  // A search looks everywhere. A category stays in force only beside the list, where it can be seen and taken off.
  const picked = filter.categoryId && (!query || (wide && month.some((e) => e.categoryId === filter.categoryId))) ? filter.categoryId : null, clip = clipped && !query;
  const matches = useMemo(() => latest(picked || clip ? month.filter((e) => (!picked || e.categoryId === picked) && (!clip || receipts.has(e.id))) : month), [month, picked, clip, receipts]);
  // The words of years of expenses are put together a little at a time while nothing else happens, so the first letter typed doesn't wait for them.
  useEffect(() => { let n = 0; const stop = idle(function more() { if (prepareSearch(getState().data, n, 250)) { n += 250; return more; } return null; }); return stop; }, []);
  // The first screenful comes at once, so the tab opens without a wait. More follows as the person scrolls.
  const [shown, setShown] = useState(FIRST);
  const [of, setOf] = useState({ filter, clipped });
  if (of.filter !== filter || of.clipped !== clipped) { setOf({ filter, clipped }); setShown(FIRST); }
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
  const chosen = filter.categoryId && !inUse.some((c) => c.id === filter.categoryId) ? [categories.find(filter.categoryId)] : []; // still there to be taken off
  const parts = wide ? byCategory(back.size ? month.map((e) => (back.has(e.id) ? { ...e, amount: e.amount - back.get(e.id)! } : e)) : month) : [];
  const nothing = !isWide(wanted) || filter.categoryId || clipped;

  return (
    <Page wide title="History" trailing={free ? undefined : <MonthButtons month={filter.month} onChange={(m) => setFilter({ month: m, categoryId: null })} />}>
      <div className="mb-3 flex gap-2.5">
      <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-fill px-4 focus-within:outline-2 focus-within:outline-tint">
        <IoSearch className="shrink-0 text-[19px] text-second" aria-hidden />
        <input id="search" type="text" inputMode="search" enterKeyHint="search" value={filter.query} onChange={(e: any) => setFilter({ query: e.target.value })} onKeyDown={(e: any) => { if (e.key === 'Enter') e.target.blur(); }}
          placeholder="Search all expenses" aria-label="Search all expenses" autoComplete="off" className="min-w-0 flex-1 bg-transparent outline-none" />
        {filter.query && <button type="button" aria-label="Clear search" onClick={() => setFilter({ query: '' })} className="-mr-3 flex size-11 items-center justify-center text-[19px] text-second"><IoCloseCircle aria-hidden /></button>}
      </label>
      <button type="button" onClick={() => setFiltering(true)} aria-label={chips.length || all ? `Filters, ${chips.length + (all ? 1 : 0)} on` : 'Filters'} className={`relative flex size-11 shrink-0 items-center justify-center rounded-full text-[21px] active:opacity-60 ${chips.length || all ? 'bg-pri text-onpri' : 'bg-fill'}`}><IoOptionsOutline aria-hidden /></button>
      </div>
      {(chips.length > 0 || all) && (
        <div role="group" aria-label="Filters on" className="mb-1.5 flex flex-wrap gap-x-2">
          {[...(all ? [{ key: 'all', label: 'All months', off: () => setFilter({ all: false }) }] : []), ...chips.map((c) => ({ key: c.key, label: c.label, off: () => setFilter({ more: c.without }) }))].map((c) => (
            <button key={c.key} type="button" onClick={c.off} aria-label={`Remove ${c.label}`} className="flex min-h-11 items-center active:opacity-60"><span className="flex h-9 max-w-[260px] items-center gap-1.5 rounded-full bg-fill pr-2.5 pl-4 text-sub font-medium"><span className="truncate">{c.label}</span><IoClose className="shrink-0 text-[17px] text-second" aria-hidden /></span></button>
          ))}
          {chips.length + (all ? 1 : 0) > 1 && <button type="button" onClick={() => setFilter({ more: WIDE, all: false })} className="flex min-h-11 items-center px-2 text-sub font-medium text-tint active:opacity-50">Clear All</button>}
        </div>
      )}
      <div className="wide:mt-5 wide:grid wide:grid-cols-[minmax(0,1fr)_minmax(260px,340px)] wide:items-start wide:gap-x-8">
      <div className="min-w-0">

      {!query && (wide ? some : inUse.length > 1 || some || chosen.length > 0) && (
        <div role="group" aria-label="Filter by category" className="no-bar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4">
          {[{ id: null as string | null, name: 'All' }, ...(some ? [{ id: CLIPPED as string | null, name: 'Receipts' }] : []), ...(wide ? [] : [...inUse, ...chosen])].map((c) => {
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
        <h2 className="text-body font-semibold">{query ? `${matches.length} ${matches.length === 1 ? 'result' : 'results'}` : all ? 'All months' : monthLabel(filter.month)}{!query && nothing && matches.length > 0 && <span className="font-normal text-second"> · {matches.length}</span>}</h2>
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
      {matches.length === 0 && (query || !isWide(wanted)
        ? <Empty icon="receipt" title="No matches">{isWide(wanted) ? 'Try a note, category, account or amount.' : all || query ? 'Nothing fits these filters.' : `Nothing in ${monthLabel(filter.month)} fits these filters.`}{!isWide(wanted) && !all && !query && <span className="mt-4 block"><button type="button" onClick={() => setFilter({ all: true })} className="min-h-11 px-3 font-medium text-tint active:opacity-50">Look in All Months</button></span>}</Empty>
        : <Empty icon="receipt" title="No expenses">{clipped ? 'Nothing with a receipt here this month.' : filter.categoryId ? 'Nothing in this category this month.' : 'Expenses you add will show up here.'}</Empty>)}
      </div>
      {wide && parts.length > 0 && (
        <aside aria-label="By category" className="sticky top-[calc(64px+env(safe-area-inset-top))]">
          <h2 className="mb-5 px-1 text-body font-semibold">By category</h2>
          <div className="card overflow-hidden rounded-[26px]">
            {parts.map(({ categoryId, amount }) => { const c = categories.find(categoryId), on = picked === categoryId; return <Row key={categoryId} dot pressed={on} muted={picked !== null && !on} icon={<span aria-hidden className={`mx-1 size-2.5 shrink-0 rounded-full ${bgOf[c.color]}`} />} title={c.name} value={<span className="tabular-nums">{formatINR(amount)}</span>} onClick={() => setFilter({ categoryId: on ? null : categoryId })} />; })}
          </div>
        </aside>
      )}
      </div>
      {filtering && <FilterSheet onClose={() => setFiltering(false)} />}
    </Page>
  );
}
