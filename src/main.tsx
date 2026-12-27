import { startTransition, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { autoBackup, HAS_CLOUD } from './lib/autobackup.ts';
import { clockTime, monthOf } from './lib/dates.ts';
import { DEVICE, installed } from './lib/device.ts';
import { checkingOwner } from './lib/lock.ts';
import { comeBack, getState, onChange, packNow, refresh, usePick } from './lib/store.ts';
import { openReceipts } from './lib/receipts.ts';
import { prepare } from './lib/remember.ts';
import type { Data, Entry } from './lib/types.ts';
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
import { ReceiptsPage } from './screens/Receipts.tsx';
import { Settings } from './screens/Settings.tsx';
import { TripPage } from './screens/Trips.tsx';
import { Welcome } from './screens/Welcome.tsx';
import { BigButton, Empty } from './ui/List.tsx';
import { Guard } from './ui/Guard.tsx';
import { AlertHost, askConfirm } from './ui/Sheet.tsx';
import { ToastHost } from './ui/Toast.tsx';
import './ui/keyboard.ts';
import { SideBar } from './ui/SideBar.tsx';
import { TabBar } from './ui/TabBar.tsx';
import { useDesk } from './ui/media.ts';
import { watchMouse } from './ui/mouse.ts';
import { WIDE } from './lib/search.ts';
import { amountIn, takeShared } from './lib/shared.ts';
import { PictureError, takePicture } from './lib/picture.ts';
import { MOST } from './lib/receipts.ts';
import { watchEffects } from './ui/effects.ts';
import { idle } from './ui/idle.ts';
import { useThisLook } from './ui/look.ts';
import { act, TABS, UIContext, type Filter, type Tab, type UI } from './ui/nav.ts';

interface Route { tab: Tab; pages: string[] }
const PAGES: Record<Tab, string[]> = { home: ['settings', 'personalise', 'layout', 'recurring', 'categories', 'receipts', 'lock', 'privacy', ...(HAS_CLOUD ? ['cloud'] : [])], history: [], bills: ['recurring'], insights: [], money: ['banks', 'cards', 'friends'] };
const isPage = (tab: Tab, page: string) => PAGES[tab].includes(page) || (tab !== 'history' && tab !== 'insights' && page.startsWith('place-')) || ((tab === 'money' || tab === 'home') && (page.startsWith('person-') || page.startsWith('trip-')));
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
const fromShortcut = location.search === '?add', fromShare = location.search === '?shared';
if (fromShortcut || fromShare) history.replaceState(null, '', location.pathname + location.hash);

/** Quick Add, or the form of one expense. `at` is the clock time it was opened, or empty while it's only made ready from `made`. */
interface Open { key: number; made: Data; at: string | null; entry?: Entry | undefined; start?: Start | undefined }
let sheetKey = 0;

function App() {
  const status = usePick((s) => s.status), today = usePick((s) => s.today), settings = usePick((s) => s.data.settings);
  const [route, setRoute] = useState(readRoute);
  const [filter, setFilterState] = useState<Filter>({ month: monthOf(today), all: false, categoryId: null, query: '', more: WIDE });
  const [sheet, setSheet] = useState<Open | null>(null);
  const openSheet = useCallback((s: Partial<Open> = {}) => setSheet((now) => ({ ...(s.entry || s.start || !now || now.at !== null || now.made !== getState().data ? { key: ++sheetKey, made: getState().data, ...s } : now), at: clockTime() })), []);
  const closeSheet = useCallback(() => setSheet(null), []);
  const scroll = useRef<Record<string, number>>({});
  const at = useRef('');

  useEffect(() => { const on = () => setRoute(readRoute()); addEventListener('popstate', on); return () => removeEventListener('popstate', on); }, []);
  // The bar shows the chosen tab at once. The page follows as soon as the phone has put it together.
  const shown = useDeferredValue(route), spot = hashOf(shown);
  useLayoutEffect(() => { at.current = spot; window.scrollTo(0, scroll.current[spot] ?? 0); }, [spot]);
  useEffect(() => { const on = () => { scroll.current[at.current] = window.scrollY; }; addEventListener('scroll', on, { passive: true }); return () => removeEventListener('scroll', on); }, []);
  useEffect(() => { if (status === 'ready' && settings.onboarded && (settings.openToAdd || fromShortcut) && !fromShare) openSheet(); }, [status === 'ready']);
  // Another app shared a picture or a text: Quick Add opens with it. Nothing is saved until the person says so.
  useEffect(() => { if (status === 'ready' && settings.onboarded && fromShare) void sharedStart().then((start) => { if (start) openSheet({ start }); }); }, [status === 'ready', settings.onboarded]);
  // Quick Add is put together while nothing else happens, so it's there the moment + is tapped. Any change makes a new one.
  useEffect(() => {
    if (!settings.onboarded) return;
    let stop = () => {};
    const ready = () => { stop(); stop = idle(() => { startTransition(() => setSheet((now) => now ?? { key: ++sheetKey, made: getState().data, at: null })); return null; }, 700); };
    ready();
    const off = onChange(() => { setSheet((now) => (now && now.at === null && now.made !== getState().data ? null : now)); ready(); });
    return () => { stop(); off(); };
  }, [sheet === null, settings.onboarded]);
  // The lock: on from the start, and again after the app has been away long enough.
  const { lock, theme, accent, phone } = settings;
  const [locked, setLocked] = useState(() => getState().data.settings.lock !== null);
  const entered = useRef(false);
  useEffect(() => { if (status === 'ready' && !lock) setLocked(false); }, [status]);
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

  const goTab = useCallback((tab: Tab, page?: string) => {
    const now = readRoute(), next: Route = { tab, pages: page ? [page] : [] };
    if (hashOf(now) === hashOf(next)) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    if (page || (tab === 'history' && tab !== now.tab)) scroll.current[hashOf(next)] = 0;
    history.replaceState(null, '', hashOf(next));
    setRoute(next);
  }, []);
  const ui = useMemo<UI>(() => ({
    ...shown, filter, goTab,
    push: (page) => { const { tab, pages } = readRoute(), next = { tab, pages: [...pages, page] }; scroll.current[hashOf(next)] = 0; history.pushState({ pushed: true }, '', hashOf(next)); setRoute(next); },
    back: () => {
      if (history.state?.pushed) { history.back(); return; }
      const { tab, pages } = readRoute(), next = { tab, pages: pages.slice(0, -1) };
      history.replaceState(null, '', hashOf(next)); setRoute(next);
    },
    setFilter: (f) => setFilterState((old) => ({ ...old, ...f })),
    inHistory: (f) => { setFilterState((old) => ({ month: old.month, all: false, categoryId: null, query: '', more: WIDE, ...f })); goTab('history'); },
    add: (start) => openSheet(start ? { start } : {}),
    edit: (entry) => openSheet({ entry }),
  }), [shown, filter]);

  act.edit = ui.edit;
  const desk = useDesk(), free = status === 'ready' && settings.onboarded && !(lock !== null && locked);
  // Keys for people at a computer. Never while something is open or being typed in.
  useEffect(() => {
    if (!free) return;
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || (e.target as HTMLElement).matches?.('input, textarea, select, [role=slider]') || document.querySelector('dialog[open]')) return;
      const step = (label: string) => document.querySelector<HTMLButtonElement>(`main [data-step="${label}"]:not(:disabled)`)?.click();
      if (e.key === 'n' || e.key === 'N' || e.key === '+') openSheet();
      else if (e.key === '/') { goTab('history'); setTimeout(() => document.getElementById('search')?.focus(), 80); }
      else if (/^[1-5]$/.test(e.key)) goTab(TABS[Number(e.key) - 1]!.id);
      else if (e.key === 'ArrowLeft') step('back'); else if (e.key === 'ArrowRight') step('on');
      else if (e.key === 'Escape' && readRoute().pages.length) ui.back();
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, [free, ui]);

  if (status === 'loading') return null;
  if (status === 'failed') {
    return (
      <main className="flex min-h-dvh flex-col justify-center"><Empty icon="shield" title="Can't open your data">
        <p className="mb-5">If Kharchly is open in another window or tab, close that one first. The browser may also be in a private window, or your {DEVICE} may be out of storage. Nothing has been deleted.</p>
        <BigButton onClick={() => location.reload()}>Try Again</BigButton>
      </Empty></main>
    );
  }
  const shut = lock !== null && locked;
  if (shut && !entered.current) return <><LockScreen lock={lock} onOpen={() => { entered.current = true; setLocked(false); }} /><AlertHost /></>;
  entered.current = true;
  if (!settings.onboarded) return <><Welcome /><ToastHost /><AlertHost /></>;
  const page = shown.pages.at(-1) ?? '';
  const screen = page === 'settings' ? <Settings /> : page === 'personalise' ? <Personalise /> : page === 'layout' ? <HomeLayout /> : page === 'recurring' ? <RecurringList /> : page === 'categories' ? <Categories /> : page === 'lock' ? <LockPage /> : page === 'cloud' ? <CloudPage /> : page === 'privacy' ? <Privacy /> : page === 'receipts' ? <ReceiptsPage />
    : page === 'banks' ? <BanksPage /> : page === 'cards' ? <CardsPage /> : page === 'friends' ? <FriendsPage /> : page.startsWith('person-') ? <PersonPage id={nameIn(page)} />
    : page.startsWith('trip-') ? <TripPage id={nameIn(page)} />
    : page ? <PlacePage place={nameIn(page)} />
    : shown.tab === 'history' ? <History /> : shown.tab === 'bills' ? <BillsTab /> : shown.tab === 'insights' ? <Insights /> : shown.tab === 'money' ? <Money /> : <Home />;
  return (
    <UIContext value={ui}>
      <div className="beside"><main key={spot}>{screen}</main></div>
      {desk ? <SideBar tab={route.tab} inSettings={route.pages[0] === 'settings'} goTab={goTab} add={openSheet as () => void} /> : <TabBar tab={route.tab} goTab={goTab} add={openSheet as () => void} />}
      {sheet && <Guard key={sheet.key} hidden={sheet.at === null}><ExpenseSheet entry={sheet.entry} start={sheet.start} openedAt={sheet.at} onClose={closeSheet} /></Guard>}
      {shut && <LockScreen lock={lock} onOpen={() => setLocked(false)} />}
      <ToastHost />
      <AlertHost />
    </UIContext>
  );
}

/** Makes what another app shared ready for Quick Add. */
async function sharedStart(): Promise<Start | null> {
  const got = await takeShared().catch(() => null);
  if (!got) return null;
  const pictures: NonNullable<Start['pictures']> = []; let problem = '';
  for (const f of got.files.slice(0, MOST)) try { pictures.push(await takePicture(f)); } catch (e) { problem = e instanceof PictureError ? e.message : "Kharchly can't open that file. Choose a photo or a screenshot."; }
  const amount = amountIn(got.text);
  if (problem) void askConfirm({ title: "Couldn't add that", message: problem, confirm: 'OK', only: true });
  return pictures.length || amount ? { pictures, ...(amount ? { amount } : {}) } : null;
}

// ---------- start ----------
const box = document.getElementById('root')!;
if (window.self !== window.top) box.textContent = 'Open Kharchly in its own tab.'; // another website could otherwise lay its own buttons over these
else if (!(window as { kharchlyOld?: boolean }).kharchlyOld) {
  const root = createRoot(box, { onUncaughtError: (e) => { console.error(e); root.render(<Crash />); } });
  // Drawn once, when the data is there. public/theme.js asked for it while this file was still being read.
  void refresh().then(() => {
    root.render(<App />);
    idle(() => { void autoBackup(); return null; }, 2500); // waits until the app has settled
    void watchEffects();
    idle(() => { prepare(getState().data.entries); return () => { void openReceipts().catch(() => {}); return null; }; }, 500);
    // A copy that is quick to read, made a while after the last change, or at once when the app is put away.
    let stop = idle(() => { void packNow(); return null; }, 4000);
    onChange(() => { stop(); stop = idle(() => { void packNow(); return null; }, 4000); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void packNow(); });
  });
}
// Kharchly is laid out for a phone held upright. A tablet can turn as it likes.
if (installed() && Math.min(screen.width, screen.height) < 600) (screen.orientation as { lock?: (o: string) => Promise<void> } | undefined)?.lock?.('portrait').catch(() => {});
addEventListener('online', () => void autoBackup(true));

// Look for bills that came due whenever the app comes back to the front, and just after midnight.
const catchUpIfNeeded = () => { if (document.visibilityState === 'visible') void comeBack().then(() => autoBackup()); };
document.addEventListener('visibilitychange', catchUpIfNeeded);
addEventListener('pageshow', (e) => { if (e.persisted) catchUpIfNeeded(); });
const watchMidnight = () => {
  const now = new Date();
  setTimeout(() => { if (getState().status === 'ready') catchUpIfNeeded(); watchMidnight(); }, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2).getTime() - now.getTime());
};
watchMidnight();

watchMouse();
// Safari only shows pressed states on buttons when the page listens for touches.
document.addEventListener('touchstart', () => {}, { passive: true });

// Offline copy. Look for a newer version on every launch; it is used from the next launch on.
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then((r) => { if (r.active && navigator.onLine) return r.update(); }).catch((e) => console.warn(e));
}
