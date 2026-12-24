import { useState } from 'react';
import { IoAdd, IoCloseCircle } from 'react-icons/io5';
import { typedToPaise } from '../lib/money.ts';
import { addAccount, patchSettings, setBudget } from '../lib/store.ts';
import { BigButton, Group, MoneyField } from '../ui/List.tsx';
import { Sheet, SheetBody, TextButton } from '../ui/Sheet.tsx';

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
  <ol className="mb-6 overflow-hidden rounded-[24px] bg-cell">
    {STEPS.map((s, i) => (
      <li key={i} className="flex items-start gap-3 px-4 py-3"><span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-fill text-sub font-semibold">{i + 1}</span><span className="pt-0.5">{s}</span></li>
    ))}
  </ol>
);
export const InstallSheet = ({ onClose }: { onClose: () => void }) => (
  <Sheet title="Add to Home Screen" onClose={onClose}><SheetBody><Steps /></SheetBody></Sheet>
);

export function Welcome() {
  const [install, setInstall] = useState(needsInstall());
  const [budget, setBudgetText] = useState('');
  const [names, setNames] = useState<string[]>(['']);
  const [busy, setBusy] = useState(false);
  const finish = async (save: boolean) => {
    if (busy) return;
    setBusy(true);
    window.scrollTo(0, 0);
    if (save) {
      const amount = typedToPaise(budget);
      if (amount > 0) await setBudget(amount);
      for (const name of new Set(names.map((n) => n.trim()).filter(Boolean))) await addAccount(name);
    }
    if (!(await patchSettings({ onboarded: true }))) setBusy(false);
  };
  return (
    <main className="mx-auto flex min-h-dvh max-w-[560px] flex-col px-5 pt-[calc(28px+env(safe-area-inset-top))] pb-[calc(20px+env(safe-area-inset-bottom)+var(--kb,0px))]">
      <img src="icon-192.png" alt="" width="68" height="68" className="mb-5 rounded-[16px]" />
      {install ? (
        <>
          <h1 className="text-large font-bold">Put Kharchly on your Home Screen</h1>
          <p className="mt-2 mb-6 text-second">Do this first. Expenses you add here in Safari won't move to the installed app.</p>
          <Steps />
          <div className="mt-auto flex justify-center"><TextButton onClick={() => setInstall(false)}>Use it in Safari anyway</TextButton></div>
        </>
      ) : (
        <>
          <h1 className="text-large font-bold">Welcome to Kharchly</h1>
          <p className="mt-2 mb-6 text-second">Two quick things, and you can change both later in Settings.</p>
          <Group footer="The most you want to spend in a month, including rent and bills."><MoneyField label="Monthly budget" value={budget} onChange={setBudgetText} /></Group>
          <Group title="Bank accounts" footer="Just names, such as the bank. Never account numbers.">
            {names.map((n, i) => (
              <div key={i} data-field="" className="relative flex min-h-[52px] items-center pl-4 after:absolute after:right-4 after:bottom-0 after:left-4 after:h-px after:origin-bottom after:scale-y-50 after:bg-line">
                <input type="text" value={n} onChange={(e: any) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))} onKeyDown={(e: any) => { if (e.key === 'Enter') e.target.blur(); }} placeholder="Account name" aria-label={`Account ${i + 1} name`} maxLength={24} autoComplete="off" autoCapitalize="words" enterKeyHint="done" className="min-h-11 min-w-0 flex-1 bg-transparent pr-3 outline-none" />
                {names.length > 1 && <button type="button" aria-label={`Remove account ${i + 1}`} onClick={() => setNames(names.filter((_, j) => j !== i))} className="flex size-11 items-center justify-center text-[20px] text-second"><IoCloseCircle aria-hidden /></button>}
              </div>
            ))}
            <button type="button" onClick={() => setNames([...names, ''])} className="flex min-h-[52px] w-full items-center gap-1.5 px-4 font-medium text-tint active:bg-press"><IoAdd className="text-[20px]" aria-hidden />Add another</button>
          </Group>
          <div className="mt-auto flex flex-col gap-1">
            <BigButton disabled={busy} onClick={() => void finish(true)}>Start</BigButton>
            <div className="flex justify-center"><TextButton onClick={() => void finish(false)}>Skip for now</TextButton></div>
          </div>
        </>
      )}
    </main>
  );
}
