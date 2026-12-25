import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { autoBackup, HAS_CLOUD } from './lib/autobackup.ts';
import { monthOf } from './lib/dates.ts';
import { DEVICE, installed } from './lib/device.ts';
import { checkingOwner } from './lib/lock.ts';
import { getState, refresh, useStore } from './lib/store.ts';
import type { Entry } from './lib/types.ts';
import { BillsTab } from './screens/BillsTab.tsx';
import { CloudPage } from './screens/Cloud.tsx';
import { Crash } from './screens/Crash.tsx';
import { ExpenseSheet, type Start } from './screens/Expense.tsx';
import { History } from './screens/History.tsx';
import { Home } from './screens/Home.tsx';
import { Insights } from './screens/Insights.tsx';
import { LockPage, LockScreen } from './screens/Lock.tsx';
import { Categories, RecurringList } from './screens/Manage.tsx';
import { BanksPage, CardsPage, Money, PlacePage } from './screens/Money.tsx';
import { FriendsPage, PersonPage } from './screens/People.tsx';
import { HomeLayout, Personalise } from './screens/Personalise.tsx';
import { Privacy } from './screens/Privacy.tsx';
import { Settings } from './screens/Settings.tsx';
import { Welcome } from './screens/Welcome.tsx';
import { BigButton, Empty } from './ui/List.tsx';
import { AlertHost } from './ui/Sheet.tsx';
import { ToastHost } from './ui/Toast.tsx';
import './ui/keyboard.ts';
import { TabBar } from './ui/TabBar.tsx';
import { watchEffects } from './ui/effects.ts';
import { useThisLook } from './ui/look.ts';
import { TABS, UIContext, type Filter, type Tab, type UI } from './ui/nav.ts';

interface Route { tab: Tab; pages: string[] }
const PAGES: Record<Tab, string[]> = { home: ['settings', 'personalise', 'layout', 'recurring', 'categories', 'lock', 'privacy', ...(HAS_CLOUD ? ['cloud'] : [])], history: [], bills: ['recurring'], insights: [], money: ['banks', 'cards', 'friends'] };
const isPage = (tab: Tab, page: string) => PAGES[tab].includes(page) || (tab !== 'history' && tab !== 'insights' && page.startsWith('place-')) || ((tab === 'money' || tab === 'home') && page.startsWith('person-'));
/** A page's name from its address. A broken address gives an empty name, which shows as something that no longer exists. */
const nameIn = (page: string): string => { try { return decodeURIComponent(page.slice(page.indexOf('-') + 1)); } catch { return ''; } };
const hashOf = ({ tab, pages }: Route) => `#/${[tab, ...pages].join('/')}`;
function readRoute(): Route {
  const [first = '', ...pages] = location.hash.replace(/^#\/?/, '').split('/');
  const tab = TABS.find((t) => t.id === first)?.id ?? 'home';
  return { tab, pages: pages.every((p) => isPage(tab, p)) ? pages : [] };
}

// The lock's own page asks for the PIN again, so a fresh start doesn't land on it right after unlocking.
if (location.hash.endsWith('/lock')) history.replaceState(null, '', '#/home/settings');

// Holding the icon on Android offers Add expense, which opens this address.
const fromShortcut = location.search === '?add';
if (fromShortcut) history.replaceState(null, '', location.pathname + location.hash);

function App() {
  const { status, today, data } = useStore();
  const [route, setRoute] = useState(readRoute);
  const [filter, setFilterState] = useState<Filter>({ month: monthOf(today), categoryId: null, query: '' });
  const [sheet, setSheet] = useState<{ entry?: Entry; start?: Start | undefined; key: number } | null>(null);
  const scroll = useRef<Record<string, number>>({});
  const at = useRef('');

  useEffect(() => { const on = () => setRoute(readRoute()); addEventListener('popstate', on); return () => removeEventListener('popstate', on); }, []);
  const spot = hashOf(route);
  useLayoutEffect(() => { at.current = spot; window.scrollTo(0, scroll.current[spot] ?? 0); }, [spot]);
  useEffect(() => { const on = () => { scroll.current[at.current] = window.scrollY; }; addEventListener('scroll', on, { passive: true }); return () => removeEventListener('scroll', on); }, []);
  useEffect(() => { if (status === 'ready' && data.settings.onboarded && (data.settings.openToAdd || fromShortcut)) setSheet({ key: Date.now() }); }, [status === 'ready']);
  // The lock: on from the start, and again after the app has been away long enough.
  const { lock, theme, accent, phone } = data.settings;
  const [locked, setLocked] = useState(true);
  const entered = useRef(false);
  useEffect(() => { if (status === 'ready') { if (!lock) setLocked(false); } }, [status]);
  useLayoutEffect(() => { if (status === 'ready') useThisLook({ theme, accent, phone }); }, [status, theme, accent, phone]);
  useEffect(() => {
    let left = 0;
    const cover = document.documentElement.classList;
    const on = () => {
      const now = getState().data.settings.lock;
      if (document.visibilityState === 'hidden') { left = Date.now(); if (now) cover.add('covered'); return; }
      const away = Date.now() - left;
      if (now && left && !checkingOwner() && (away < 0 || away >= now.after * 1000)) setLocked(true);
      setTimeout(() => cover.remove('covered'), 60); // after the lock is drawn
    };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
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
    add: (start) => setSheet({ start, key: Date.now() }),
    edit: (entry) => setSheet({ entry, key: Date.now() }),
  }), [route, filter]);

  if (status === 'loading') return null;
  if (status === 'failed') {
    return (
      <main className="flex min-h-dvh flex-col justify-center"><Empty icon="shield" title="Can't open your data">
        <p className="mb-5">The browser may be in a private window, or your {DEVICE} may be out of storage. Nothing has been deleted.</p>
        <BigButton onClick={() => location.reload()}>Try Again</BigButton>
      </Empty></main>
    );
  }
  const shut = lock !== null && locked;
  if (shut && !entered.current) return <><LockScreen lock={lock} onOpen={() => { entered.current = true; setLocked(false); }} /><AlertHost /></>;
  entered.current = true;
  if (!data.settings.onboarded) return <><Welcome /><ToastHost /><AlertHost /></>;
  const page = route.pages.at(-1) ?? '';
  const screen = page === 'settings' ? <Settings /> : page === 'personalise' ? <Personalise /> : page === 'layout' ? <HomeLayout /> : page === 'recurring' ? <RecurringList /> : page === 'categories' ? <Categories /> : page === 'lock' ? <LockPage /> : page === 'cloud' ? <CloudPage /> : page === 'privacy' ? <Privacy />
    : page === 'banks' ? <BanksPage /> : page === 'cards' ? <CardsPage /> : page === 'friends' ? <FriendsPage /> : page.startsWith('person-') ? <PersonPage id={nameIn(page)} />
    : page ? <PlacePage place={nameIn(page)} />
    : route.tab === 'history' ? <History /> : route.tab === 'bills' ? <BillsTab /> : route.tab === 'insights' ? <Insights /> : route.tab === 'money' ? <Money /> : <Home />;
  return (
    <UIContext value={ui}>
      <main key={spot}>{screen}</main>
      <TabBar tab={route.tab} goTab={goTab} add={() => ui.add()} />
      {sheet && <ExpenseSheet key={sheet.key} entry={sheet.entry} start={sheet.start} onClose={() => setSheet(null)} />}
      {shut && <LockScreen lock={lock} onOpen={() => setLocked(false)} />}
      <ToastHost />
      <AlertHost />
    </UIContext>
  );
}

// ---------- start ----------
const box = document.getElementById('root')!;
if (window.self !== window.top) box.textContent = 'Open Kharchly in its own tab.'; // another website could otherwise lay its own buttons over these
else if (!(window as { kharchlyOld?: boolean }).kharchlyOld) {
  const root = createRoot(box, { onUncaughtError: (e) => { console.error(e); root.render(<Crash />); } });
  root.render(<App />);
}
void refresh().then(() => { setTimeout(() => void autoBackup(), 2500); void watchEffects(); }); // the backup waits until the app has settled
// Kharchly is laid out for a phone held upright. A tablet can turn as it likes.
if (installed() && Math.min(screen.width, screen.height) < 600) (screen.orientation as { lock?: (o: string) => Promise<void> } | undefined)?.lock?.('portrait').catch(() => {});
addEventListener('online', () => void autoBackup(true));

// Look for bills that came due whenever the app comes back to the front, and just after midnight.
const catchUpIfNeeded = () => { if (document.visibilityState === 'visible') void refresh().then(() => autoBackup()); };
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
