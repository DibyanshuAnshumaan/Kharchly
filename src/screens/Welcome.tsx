import { useState } from 'react';
import { IoClose, IoCopyOutline, IoDownloadOutline } from 'react-icons/io5';
import { HAS_CLOUD } from '../lib/autobackup.ts';
import { budgetFor } from '../lib/budget.ts';
import { monthOf } from '../lib/dates.ts';
import { ANDROID, APPLE, BROWSER, DEVICE, installed, MAC_SAFARI } from '../lib/device.ts';
import { formatINR } from '../lib/money.ts';
import { patchSettings, useStore } from '../lib/store.ts';
import { BigButton, Group, Row } from '../ui/List.tsx';
import { Sheet, SheetBody, TextButton } from '../ui/Sheet.tsx';
import { toast } from '../ui/Toast.tsx';
import { useInstall } from '../ui/install.ts';
import { RestoreSheet } from './Cloud.tsx';
import { AccountList } from './Manage.tsx';
import { BudgetSheet } from './Settings.tsx';

const B = ({ children }: { children: string }) => <b className="font-semibold">{children}</b>;
const LAST = <>Open Kharchly from its new icon.</>;
const STEPS = APPLE ? [
  <>In Safari, tap the <B>Share</B> button. On newer iPhones it's inside the <B>•••</B> menu.</>,
  <>Scroll down and tap <B>Add to Home Screen</B>.</>,
  <>If you see <B>Open as Web App</B>, leave it on. Then tap <B>Add</B>.</>,
  <>Open Kharchly from its new icon and start there.</>,
] : MAC_SAFARI ? [
  <>In Safari's menu bar, click <B>File</B>, then <B>Add to Dock</B>.</>,
  <>Click <B>Add</B>.</>, <>Open Kharchly from the Dock.</>,
] : BROWSER === 'samsung' ? [
  <>Tap the install arrow in the address bar. If there isn't one, tap <B>☰</B>, then <B>Add page to</B>, then <B>Home screen</B>.</>,
  <>Tap <B>Install</B> or <B>Add</B>.</>, LAST,
] : BROWSER === 'firefox' ? [
  <>Tap the <B>⋮</B> menu, then <B>Install</B> or <B>Add to Home screen</B>.</>,
  <>Tap <B>Add automatically</B>.</>, LAST,
] : [
  <>Tap the <B>⋮</B> menu at the top right.</>,
  <>Tap <B>Add to Home screen</B> or <B>Install app</B>.</>,
  <>Tap <B>Install</B>.</>, LAST,
];
const Steps = () => (
  <ol className="card mb-6 overflow-hidden rounded-[26px]">
    {STEPS.map((s, i) => (
      <li key={i} className="flex items-start gap-3 px-4 py-3"><span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-fill text-sub font-semibold">{i + 1}</span><span className="pt-0.5">{s}</span></li>
    ))}
  </ol>
);
const InstallSheet = ({ onClose }: { onClose: () => void }) => (
  <Sheet title={APPLE ? 'Add to Home Screen' : 'Install Kharchly'} onClose={onClose}><SheetBody><Steps /></SheetBody></Sheet>
);

/** On an iPhone the installed app starts empty, so it matters to say so. Elsewhere it opens with what is already there. */
const NOTE = APPLE || MAC_SAFARI ? "Expenses added in Safari don't move to the installed app." : 'It gets its own icon, opens full screen and works offline. What you have already added stays.';
/** A line that installs the app, or shows how. Nothing once it is installed. */
export function InstallRow() {
  const { how, ask } = useInstall();
  const [open, setOpen] = useState(false);
  if (!how && !open) return null;
  return (
    <Group footer={NOTE}>
      <Row slim={<IoDownloadOutline className="text-tint" />} tint title={APPLE ? 'Add Kharchly to Home Screen' : 'Install Kharchly'} onClick={() => (how === 'button' ? void ask() : setOpen(true))} chevron={how === 'steps'} />
      {open && <InstallSheet onClose={() => setOpen(false)} />}
    </Group>
  );
}
const LATER = 'kharchly-install-later';
/** The same offer on Home, once there is something worth keeping. Gone for good after a no. */
export function InstallCard() {
  const { how, ask } = useInstall();
  const { data } = useStore();
  const [open, setOpen] = useState(false);
  const [later, setLater] = useState(() => { try { return localStorage.getItem(LATER) !== null; } catch { return true; } });
  if (APPLE || BROWSER === 'inside' || (!open && (!how || later || data.entries.length < 3))) return null;
  const no = () => { setLater(true); try { localStorage.setItem(LATER, '1'); } catch { /* it will ask again next time */ } };
  return (
    <section aria-label="Install Kharchly" className="card mb-6 flex items-center gap-3 rounded-[26px] py-2.5 pr-1.5 pl-4">
      <span className="min-w-0 flex-1"><span className="block font-medium">Install Kharchly</span><span className="block text-sub text-second">Full screen, and works offline</span></span>
      <button type="button" onClick={() => (how === 'button' ? void ask() : setOpen(true))} className="flex min-h-11 shrink-0 items-center active:opacity-60"><span className="flex h-9 items-center rounded-full bg-fill px-4 text-sub font-semibold text-tint">Install</span></button>
      <button type="button" aria-label="Not now" onClick={no} className="flex size-11 shrink-0 items-center justify-center text-[20px] text-second active:opacity-40"><IoClose aria-hidden /></button>
      {open && <InstallSheet onClose={() => setOpen(false)} />}
    </section>
  );
}

export function Welcome() {
  const { today, data } = useStore();
  // Two places where starting would leave the expenses behind: Safari on an iPhone, and a page opened inside another app.
  const inside = ANDROID && BROWSER === 'inside';
  const [first, setFirst] = useState((APPLE || inside) && !installed());
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const budget = budgetFor(data.settings.budgets, monthOf(today));
  const start = () => { window.scrollTo(0, 0); void patchSettings({ onboarded: true }); };
  const copy = () => navigator.clipboard.writeText(location.href.replace(/#.*/, '')).then(() => toast('Link copied. Paste it in Chrome.'), () => toast("Couldn't copy. Type the address in Chrome instead."));
  return (
    <>
    <div aria-hidden className="aura" />
    <main className="relative mx-auto flex min-h-dvh max-w-[560px] flex-col px-5 pt-[calc(28px+env(safe-area-inset-top))] pb-[calc(20px+env(safe-area-inset-bottom))]">
      <img src="icon-192.png" alt="" width="68" height="68" className="mb-5 rounded-[17px] shadow-[0_10px_30px_var(--drop)]" />
      {first ? (
        <>
          <h1 className="text-large font-bold tracking-[-0.025em]">{inside ? 'Open Kharchly in Chrome' : 'Put Kharchly on your Home Screen'}</h1>
          <p className="mt-2 mb-6 text-second">{inside ? "You opened this link inside another app. Expenses you add here won't show up in Chrome or in the installed app." : "Do this first. Expenses you add here in Safari won't move to the installed app."}</p>
          {inside ? <BigButton onClick={() => void copy()}><IoCopyOutline aria-hidden className="mr-2 text-[20px]" />Copy the Link</BigButton> : <Steps />}
          <div className="mt-auto flex justify-center"><TextButton onClick={() => setFirst(false)}>{inside ? 'Use it here anyway' : 'Use it in Safari anyway'}</TextButton></div>
        </>
      ) : (
        <>
          <h1 className="text-large font-bold tracking-[-0.025em]">Welcome to Kharchly</h1>
          <p className="mt-2 mb-6 text-second">Two quick things. You can skip them, or change them later in the app.</p>
          <Group footer="The most you want to spend in a month, including rent and bills.">
            <Row title="Monthly budget" value={<span className="text-second">{budget === null ? 'Not set' : formatINR(budget)}</span>} onClick={() => setBudgetOpen(true)} chevron />
          </Group>
          <AccountList title="Bank accounts" />
          {HAS_CLOUD && <Group footer={`If you used Cloud Backup before, on any device, this brings everything back to this ${DEVICE}.`}><Row tint title="I Have a Recovery Code" onClick={() => setRestoring(true)} chevron /></Group>}
          <div className="mt-auto"><BigButton onClick={start}>Start</BigButton></div>
          {budgetOpen && <BudgetSheet onClose={() => setBudgetOpen(false)} />}
          {restoring && <RestoreSheet onClose={() => setRestoring(false)} />}
        </>
      )}
    </main>
    </>
  );
}
