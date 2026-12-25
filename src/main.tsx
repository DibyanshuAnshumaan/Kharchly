import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { monthOf } from './lib/dates.ts';
import { getState, refresh, useStore } from './lib/store.ts';
import type { Entry, Recurring } from './lib/types.ts';
import { ExpenseSheet } from './screens/Expense.tsx';
import { History } from './screens/History.tsx';
import { Home } from './screens/Home.tsx';
import { Categories, RecurringList } from './screens/Manage.tsx';
import { Money, PlacePage } from './screens/Money.tsx';
import { Settings } from './screens/Settings.tsx';
import { Welcome } from './screens/Welcome.tsx';
import { BigButton, Empty } from './ui/List.tsx';
import { AlertHost } from './ui/Sheet.tsx';
import { ToastHost } from './ui/Toast.tsx';
import './ui/keyboard.ts';
import { TabBar } from './ui/TabBar.tsx';
import { UIContext, type Filter, type Tab, type UI } from './ui/nav.ts';

const TABS: Tab[] = ['home', 'history', 'money'];
interface Route { tab: Tab; pages: string[] }
const isPage = (tab: Tab, page: string) => (tab === 'home' ? ['settings', 'recurring', 'categories'].includes(page) : tab === 'money' && page.startsWith('place-'));
const hashOf = ({ tab, pages }: Route) => `#/${[tab, ...pages].join('/')}`;
function readRoute(): Route {
  const [first = '', ...pages] = location.hash.replace(/^#\/?/, '').split('/');
  const tab = TABS.find((t) => t === first) ?? 'home';
  return { tab, pages: pages.every((p) => isPage(tab, p)) ? pages : [] };
}

function App() {
  const { status, today, data } = useStore();
  const [route, setRoute] = useState(readRoute);
  const [filter, setFilterState] = useState<Filter>({ month: monthOf(today), categoryId: null, query: '' });
  const [sheet, setSheet] = useState<{ entry?: Entry; bill?: Recurring | undefined; key: number } | null>(null);
  const scroll = useRef<Record<string, number>>({});
  const at = useRef('');

  useEffect(() => { const on = () => setRoute(readRoute()); addEventListener('popstate', on); return () => removeEventListener('popstate', on); }, []);
  const spot = hashOf(route);
  useLayoutEffect(() => { at.current = spot; window.scrollTo(0, scroll.current[spot] ?? 0); }, [spot]);
  useEffect(() => { const on = () => { scroll.current[at.current] = window.scrollY; }; addEventListener('scroll', on, { passive: true }); return () => removeEventListener('scroll', on); }, []);
  useEffect(() => { if (status === 'ready' && data.settings.onboarded && data.settings.openToAdd) setSheet({ key: Date.now() }); }, [status === 'ready']);
  // A new month starts: History follows it.
  const month = useRef(monthOf(today));
  useEffect(() => { const m = monthOf(today); if (m !== month.current) { month.current = m; setFilterState((f) => ({ ...f, month: m, categoryId: null })); } }, [today]);

  const goTab = useCallback((tab: Tab) => {
    const now = readRoute();
    if (now.tab === tab && !now.pages.length) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const next: Route = { tab, pages: [] };
    if (tab === 'history' && tab !== now.tab) scroll.current[hashOf(next)] = 0;
    history.replaceState(null, '', hashOf(next));
    setRoute(next);
  }, []);
  const ui = useMemo<UI>(() => ({
    ...route, filter, goTab,
    push: (page) => { const next = { tab: route.tab, pages: [...route.pages, page] }; scroll.current[hashOf(next)] = 0; history.pushState({ pushed: true }, '', hashOf(next)); setRoute(next); },
    back: () => {
      if (history.state?.pushed) { history.back(); return; }
      const next = { tab: route.tab, pages: route.pages.slice(0, -1) };
      history.replaceState(null, '', hashOf(next)); setRoute(next);
    },
    setFilter: (f) => setFilterState((old) => ({ ...old, ...f })),
    add: (bill) => setSheet({ bill, key: Date.now() }),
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
  const page = route.pages.at(-1) ?? '';
  const screen = page === 'settings' ? <Settings /> : page === 'recurring' ? <RecurringList /> : page === 'categories' ? <Categories />
    : page ? <PlacePage place={decodeURIComponent(page.slice('place-'.length))} />
    : route.tab === 'history' ? <History /> : route.tab === 'money' ? <Money /> : <Home />;
  return (
    <UIContext value={ui}>
      <main key={spot}>{screen}</main>
      <TabBar tab={route.tab} goTab={goTab} add={() => ui.add()} />
      {sheet && <ExpenseSheet key={sheet.key} entry={sheet.entry} bill={sheet.bill} onClose={() => setSheet(null)} />}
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
