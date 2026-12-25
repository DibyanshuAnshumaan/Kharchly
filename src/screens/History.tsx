import { useEffect, useMemo, useState } from 'react';
import { IoCloseCircle, IoSearch } from 'react-icons/io5';
import { inMonth, total } from '../lib/budget.ts';
import { dayLabel, monthLabel } from '../lib/dates.ts';
import { newestFirst } from '../lib/entries.ts';
import { paidBack } from '../lib/people.ts';
import { useAccounts, useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { useStore } from '../lib/store.ts';
import { modeLabel, type Entry } from '../lib/types.ts';
import { EntryRow } from '../ui/EntryRow.tsx';
import { Empty } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { useUI } from '../ui/nav.ts';
import { MonthButtons } from './Home.tsx';

const LIMIT = 200, FIRST = 16;

export function History() {
  const { today, data } = useStore();
  const { filter, setFilter } = useUI();
  const categories = useCategories();
  const accounts = useAccounts();
  const query = filter.query.trim().toLowerCase();
  const back = paidBack(data);
  const cost = (list: Entry[]) => total(list) - list.reduce((n, e) => n + (back.get(e.id) ?? 0), 0);
  const month = useMemo(() => inMonth(data.entries, filter.month), [data.entries, filter.month]);
  const matches = useMemo(() => {
    if (!query) return newestFirst(filter.categoryId ? month.filter((e) => e.categoryId === filter.categoryId) : month);
    const words = query.replace(/[₹,]/g, '').split(/\s+/);
    return newestFirst(data.entries.filter((e) => {
      const text = `${e.note} ${categories.find(e.categoryId).name} ${e.paidBy ? '' : `${modeLabel(e.mode)} ${accounts.find(e.accountId)?.name ?? ''}`} ${[...e.shares.map((s) => s.personId), e.paidBy].map((id) => data.people.find((p) => p.id === id)?.name ?? '').join(' ')} ${e.amount / 100}`.toLowerCase();
      return words.every((w) => text.includes(w));
    }));
  }, [data, query, month, filter.categoryId]);
  // The first screenful comes at once, and the rest right after, so the tab opens without a wait.
  const [all, setAll] = useState(false);
  useEffect(() => { const t = setTimeout(() => setAll(true), 250); return () => clearTimeout(t); }, []);
  const days = new Map<string, Entry[]>();
  for (const e of matches.slice(0, all ? LIMIT : FIRST)) days.set(e.date, [...(days.get(e.date) ?? []), e]);
  const inUse = [...new Set(month.map((e) => e.categoryId))].map(categories.find).sort((a, b) => a.order - b.order);

  return (
    <Page title="History" trailing={query ? undefined : <MonthButtons month={filter.month} onChange={(m) => setFilter({ month: m, categoryId: null })} />}>
      <label className="mb-3 flex h-11 items-center gap-2 rounded-full bg-fill px-4 focus-within:outline-2 focus-within:outline-tint">
        <IoSearch className="shrink-0 text-[19px] text-second" aria-hidden />
        <input type="text" inputMode="search" enterKeyHint="search" value={filter.query} onChange={(e: any) => setFilter({ query: e.target.value })} onKeyDown={(e: any) => { if (e.key === 'Enter') e.target.blur(); }}
          placeholder="Search all expenses" aria-label="Search all expenses" autoComplete="off" className="min-w-0 flex-1 bg-transparent outline-none" />
        {filter.query && <button type="button" aria-label="Clear search" onClick={() => setFilter({ query: '' })} className="-mr-3 flex size-11 items-center justify-center text-[19px] text-second"><IoCloseCircle aria-hidden /></button>}
      </label>

      {!query && inUse.length > 1 && (
        <div role="group" aria-label="Filter by category" className="no-bar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4">
          {[{ id: null as string | null, name: 'All' }, ...inUse].map((c) => {
            const on = filter.categoryId === c.id;
            return (
              <button key={c.id ?? 'all'} type="button" aria-pressed={on} onClick={() => setFilter({ categoryId: on ? null : c.id })} className="flex min-h-11 shrink-0 items-center active:opacity-60">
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
        <section key={date} className="mb-5">
          <div className="flex items-baseline justify-between px-4 pb-1.5 text-sub text-second">
            <h3 className="font-semibold">{dayLabel(date, today)}</h3><span className="tabular-nums">{formatINR(cost(rows))}</span>
          </div>
          <div className="card overflow-hidden rounded-[26px]">{rows.map((e) => <EntryRow key={e.id} entry={e} />)}</div>
        </section>
      ))}
      {matches.length > LIMIT && <p className="px-4 pb-4 text-center text-sub text-second">Showing the latest {LIMIT} of {matches.length}. {query ? 'Add another word to narrow the search.' : 'Choose a category to see fewer.'}</p>}
      {matches.length === 0 && (query
        ? <Empty icon="receipt" title="No matches">Try a note, category, account or amount.</Empty>
        : <Empty icon="receipt" title="No expenses">{filter.categoryId ? 'Nothing in this category this month.' : 'Expenses you add will show up here.'}</Empty>)}
    </Page>
  );
}
