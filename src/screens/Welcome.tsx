import { useState } from 'react';
import { HAS_CLOUD } from '../lib/autobackup.ts';
import { budgetFor } from '../lib/budget.ts';
import { monthOf } from '../lib/dates.ts';
import { formatINR } from '../lib/money.ts';
import { patchSettings, useStore } from '../lib/store.ts';
import { BigButton, Group, Row } from '../ui/List.tsx';
import { Sheet, SheetBody, TextButton } from '../ui/Sheet.tsx';
import { RestoreSheet } from './Cloud.tsx';
import { AccountList } from './Manage.tsx';
import { BudgetSheet } from './Settings.tsx';

const isIPhone = /iPhone|iPod|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
export const needsInstall = () => isIPhone && !installed();

const STEPS = [
  <>In Safari, tap the <b className="font-semibold">Share</b> button. On newer iPhones it's inside the <b className="font-semibold">•••</b> menu.</>,
  <>Scroll down and tap <b className="font-semibold">Add to Home Screen</b>.</>,
  <>If you see <b className="font-semibold">Open as Web App</b>, leave it on. Then tap <b className="font-semibold">Add</b>.</>,
  <>Open Kharchly from its new icon and start there.</>,
];
const Steps = () => (
  <ol className="card mb-6 overflow-hidden rounded-[26px]">
    {STEPS.map((s, i) => (
      <li key={i} className="flex items-start gap-3 px-4 py-3"><span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-fill text-sub font-semibold">{i + 1}</span><span className="pt-0.5">{s}</span></li>
    ))}
  </ol>
);
export const InstallSheet = ({ onClose }: { onClose: () => void }) => (
  <Sheet title="Add to Home Screen" onClose={onClose}><SheetBody><Steps /></SheetBody></Sheet>
);

export function Welcome() {
  const { today, data } = useStore();
  const [install, setInstall] = useState(needsInstall());
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const budget = budgetFor(data.settings.budgets, monthOf(today));
  const start = () => { window.scrollTo(0, 0); void patchSettings({ onboarded: true }); };
  return (
    <>
    <div aria-hidden className="aura" />
    <main className="relative mx-auto flex min-h-dvh max-w-[560px] flex-col px-5 pt-[calc(28px+env(safe-area-inset-top))] pb-[calc(20px+env(safe-area-inset-bottom))]">
      <img src="icon-192.png" alt="" width="68" height="68" className="mb-5 rounded-[17px] shadow-[0_10px_30px_var(--drop)]" />
      {install ? (
        <>
          <h1 className="text-large font-bold tracking-[-0.025em]">Put Kharchly on your Home Screen</h1>
          <p className="mt-2 mb-6 text-second">Do this first. Expenses you add here in Safari won't move to the installed app.</p>
          <Steps />
          <div className="mt-auto flex justify-center"><TextButton onClick={() => setInstall(false)}>Use it in Safari anyway</TextButton></div>
        </>
      ) : (
        <>
          <h1 className="text-large font-bold tracking-[-0.025em]">Welcome to Kharchly</h1>
          <p className="mt-2 mb-6 text-second">Two quick things. You can skip them, or change them later in the app.</p>
          <Group footer="The most you want to spend in a month, including rent and bills.">
            <Row title="Monthly budget" value={<span className="text-second">{budget === null ? 'Not set' : formatINR(budget)}</span>} onClick={() => setBudgetOpen(true)} chevron />
          </Group>
          <AccountList title="Bank accounts" />
          {HAS_CLOUD && <Group footer="If you used Cloud Backup before, this brings everything back."><Row tint title="I Have a Recovery Code" onClick={() => setRestoring(true)} chevron /></Group>}
          <div className="mt-auto"><BigButton onClick={start}>Start</BigButton></div>
          {budgetOpen && <BudgetSheet onClose={() => setBudgetOpen(false)} />}
          {restoring && <RestoreSheet onClose={() => setRestoring(false)} />}
        </>
      )}
    </main>
    </>
  );
}
