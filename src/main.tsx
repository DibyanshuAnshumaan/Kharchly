import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { monthOf } from './lib/dates.ts';
import { getState, refresh, useStore } from './lib/store.ts';
import type { Entry } from './lib/types.ts';
import { ExpenseSheet } from './screens/Expense.tsx';
import { Goals } from './screens/Goals.tsx';
import { History } from './screens/History.tsx';
import { Home } from './screens/Home.tsx';
import { Accounts, Categories, RecurringList } from './screens/Manage.tsx';
import { Settings } from './screens/Settings.tsx';
import { Welcome } from './screens/Welcome.tsx';
import { BigButton, Empty } from './ui/List.tsx';
import { AlertHost } from './ui/Sheet.tsx';
import { ToastHost } from './ui/Toast.tsx';
import './ui/keyboard.ts';
import { TabBar } from './ui/TabBar.tsx';
import { UIContext, type Filter, type Tab, type UI } from './ui/nav.ts';

const TABS: Tab[] = ['home', 'history', 'goals', 'settings'];
const PAGES = ['recurring', 'categories', 'accounts'];
function readRoute(): { tab: Tab; page: string } {
  const [tab = '', page = ''] = location.hash.replace(/^#\/?/, '').split('/');
  const known = TABS.find((t) => t === tab) ?? 'home';
  return { tab: known, page: known === 'settings' && PAGES.includes(page) ? page : '' };
}

function App() {
  const { status, today, data } = useStore();
  const [route, setRoute] = useState(readRoute);
  const [filter, setFilterState] = useState<Filter>({ month: monthOf(today), categoryId: null, query: '' });
  const [sheet, setSheet] = useState<{ entry?: Entry; key: number } | null>(null);
  const scroll = useRef<Record<string, number>>({});
  const at = useRef('');

  useEffect(() => { const on = () => setRoute(readRoute()); addEventListener('popstate', on); return () => removeEventListener('popstate', on); }, []);
  const spot = `${route.tab}/${route.page}`;
  useLayoutEffect(() => { at.current = spot; window.scrollTo(0, scroll.current[spot] ?? 0); }, [spot]);
  useEffect(() => { const on = () => { scroll.current[at.current] = window.scrollY; }; addEventListener('scroll', on, { passive: true }); return () => removeEventListener('scroll', on); }, []);
  useEffect(() => { if (status === 'ready' && data.settings.onboarded && data.settings.openToAdd) setSheet({ key: Date.now() }); }, [status === 'ready']);
  // A new month starts: History follows it.
  const month = useRef(monthOf(today));
  useEffect(() => { const m = monthOf(today); if (m !== month.current) { month.current = m; setFilterState((f) => ({ ...f, month: m, categoryId: null })); } }, [today]);

  const goTab = useCallback((tab: Tab) => {
    const now = readRoute();
    if (now.tab === tab && !now.page) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (tab !== now.tab) scroll.current[`${tab}/`] = tab === 'history' ? 0 : scroll.current[`${tab}/`] ?? 0;
    history.replaceState(null, '', `#/${tab}`);
    setRoute({ tab, page: '' });
  }, []);
  const ui = useMemo<UI>(() => ({
    ...route, filter, goTab,
    push: (page) => { scroll.current[`settings/${page}`] = 0; if (route.tab !== 'settings') history.pushState(null, '', '#/settings'); history.pushState({ pushed: true }, '', `#/settings/${page}`); setRoute({ tab: 'settings', page }); },
    back: () => { if (history.state?.pushed) history.back(); else goTab('settings'); },
    setFilter: (f) => setFilterState((old) => ({ ...old, ...f })),
    add: () => setSheet({ key: Date.now() }),
    edit: (entry) => setSheet({ entry, key: Date.now() }),
  }), [route, filter]);

  if (status === 'loading') return null;
  if (status === 'failed') {
    return (
      <main className="flex min-h-dvh flex-col justify-center"><Empty icon="shield" title="Can't open your data">
        <p className="mb-5">Safari may be in Private Browsing, or your iPhone may be out of storage. Nothing has been deleted.</p>
        <BigButton onClick={() => location.reload()}>Try Again</BigButton>
      </Empty></main>
    );
  }
  if (!data.settings.onboarded) return <><Welcome /><ToastHost /><AlertHost /></>;
  const Screen = route.page === 'recurring' ? RecurringList : route.page === 'categories' ? Categories : route.page === 'accounts' ? Accounts
    : route.tab === 'history' ? History : route.tab === 'goals' ? Goals : route.tab === 'settings' ? Settings : Home;
  return (
    <UIContext value={ui}>
      <main key={spot}><Screen /></main>
      <TabBar tab={route.tab} goTab={goTab} add={ui.add} />
      {sheet && <ExpenseSheet key={sheet.key} entry={sheet.entry} onClose={() => setSheet(null)} />}
      <ToastHost />
      <AlertHost />
    </UIContext>
  );
}

// ---------- start ----------
createRoot(document.getElementById('root')!).render(<App />);
void refresh();

// Look for bills that came due whenever the app comes back to the front, and just after midnight.
const catchUpIfNeeded = () => { if (document.visibilityState === 'visible') void refresh(); };
document.addEventListener('visibilitychange', catchUpIfNeeded);
addEventListener('pageshow', (e) => { if (e.persisted) catchUpIfNeeded(); });
const watchMidnight = () => {
  const now = new Date();
  setTimeout(() => { if (getState().status === 'ready') catchUpIfNeeded(); watchMidnight(); }, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2).getTime() - now.getTime());
};
watchMidnight();

// Safari only shows pressed states on buttons when the page listens for touches.
document.addEventListener('touchstart', () => {}, { passive: true });

// Offline copy. Look for a newer version on every launch; it is used from the next launch on.
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then((r) => { if (r.active && navigator.onLine) return r.update(); }).catch((e) => console.warn(e));
}
