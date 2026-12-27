import { useRef, useState } from 'react';
import { IoArrowRedoOutline, IoChevronBack, IoChevronForward, IoCloudOutline, IoColorPaletteOutline, IoDownloadOutline, IoGridOutline, IoHourglassOutline, IoLockClosedOutline, IoPricetagOutline, IoReceiptOutline, IoRepeatOutline, IoShareOutline, IoShieldCheckmarkOutline, IoWalletOutline } from 'react-icons/io5';
import { HAS_CLOUD, useCloudNow } from '../lib/autobackup.ts';
import { budgetFor } from '../lib/budget.ts';
import { isLate } from '../lib/cloud.ts';
import { monthName, monthOf, shiftMonth, shortDate, todayISO } from '../lib/dates.ts';
import { DEVICE, SAFE_PLACE } from '../lib/device.ts';
import { MOST_TEXT, TOO_BIG, type ParsedBackup } from '../lib/backup.ts';
import { countIn, spanLabel } from '../lib/excel.ts';
import { firstMonth } from '../lib/index.ts';
import { useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { exportBackup, exportExcel, getState, parseBackup, patchSettings, restore, setBudget, useStore } from '../lib/store.ts';
import { receiptsNow, totalOf, useReceipts } from '../lib/receipts.ts';
import { EVERY } from '../lib/types.ts';
import { BigButton, Group, Row, Segmented, Switch } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { askConfirm, Sheet, SheetBody, useCloseSheet } from '../ui/Sheet.tsx';
import { toast } from '../ui/Toast.tsx';
import { useMouse } from '../ui/media.ts';
import { SHORTCUTS, useBack, useUI } from '../ui/nav.ts';
import { BIO } from './Lock.tsx';
import { AmountSheet } from './Amount.tsx';
import { UnspentSheet, unspentLabel } from './Leftover.tsx';
import { InstallRow } from './Welcome.tsx';

/** Checks a chosen backup file, asks, and restores it. */
export async function importFile(input: HTMLInputElement): Promise<boolean> {
  const f = input.files?.[0];
  input.value = '';
  if (!f) return false;
  const parsed: ParsedBackup = f.size > MOST_TEXT ? { ok: false, error: TOO_BIG } : parseBackup(await f.text()); // a video chosen by mistake isn't read into memory
  if (!parsed.ok) { await askConfirm({ title: "Couldn't import", message: parsed.error, confirm: 'OK', only: true }); return false; }
  const made = parsed.exportedAt && !Number.isNaN(Date.parse(parsed.exportedAt)) ? ` from ${shortDate(todayISO(new Date(parsed.exportedAt)))}` : '';
  const n = parsed.data.entries.length, here = getState().data.entries.length;
  const ok = await askConfirm({
    title: 'Replace everything?', confirm: 'Replace', danger: true,
    message: `This backup${made} has ${n} ${n === 1 ? 'expense' : 'expenses'}. ${here ? `Importing it replaces the ${here} now on this ${DEVICE}, along with your accounts, goals and settings.${totalOf(receiptsNow()).count ? ' Receipts stay with the expenses that are in it.' : ''}` : 'Importing it replaces your current accounts, goals and settings.'}`,
  });
  if (!ok) return false;
  const done = await restore(parsed.data);
  toast(done ? 'Backup restored' : "Couldn't import the backup. Nothing was changed.");
  return done;
}

export function Settings() {
  const { today, data } = useStore();
  const { push } = useUI();
  const { settings } = data;
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [excel, setExcel] = useState(false), [unspentOpen, setUnspentOpen] = useState(false);
  const mouse = useMouse();
  const { trouble } = useCloudNow();
  const { cloud } = settings;
  const file = useRef<HTMLInputElement>(null);
  const budget = budgetFor(settings.budgets, monthOf(today));
  const count = (n: number) => <span className="text-second">{n || 'None'}</span>;

  return (
    <Page wide title="Settings" back={useBack()}>
      <InstallRow />
      <div className="wide:columns-2 wide:gap-6 wide:*:break-inside-avoid">
      <Group title="Budget">
        <Row slim={<IoWalletOutline />} title="Monthly budget" value={<span className="text-second">{budget === null ? 'Not set' : formatINR(budget)}</span>} onClick={() => setBudgetOpen(true)} chevron />
        <Row slim={<IoArrowRedoOutline />} title="Unspent budget" value={<span className="text-second">{unspentLabel(settings.unspent)}</span>} onClick={() => setUnspentOpen(true)} chevron />
        <Row slim={<IoRepeatOutline />} title="Recurring expenses" value={count(data.recurring.length)} onClick={() => push('recurring')} chevron />
        <Row slim={<IoPricetagOutline />} title="Categories and limits" value={count(useCategories().active.length)} onClick={() => push('categories')} chevron />
        <Switch slim={<IoHourglassOutline />} label="Hold back upcoming bills" detail="Bills still due this month don't count as safe to spend" checked={settings.holdBills} onChange={(holdBills) => void patchSettings({ holdBills })} />
      </Group>
      <Group>
        <Row slim={<IoColorPaletteOutline />} title="Personalise" subtitle="Look, text size, Home, clock" onClick={() => push('personalise')} chevron />
      </Group>
      <Group title="Privacy">
        <Row slim={<IoLockClosedOutline />} title="App Lock" value={<span className="text-second">{!settings.lock ? 'Off' : [settings.lock.passkey && BIO, settings.lock.pin && 'PIN'].filter(Boolean).join(' and ')}</span>} onClick={() => push('lock')} chevron />
        <Row slim={<IoShieldCheckmarkOutline />} title="How your data is handled" onClick={() => push('privacy')} chevron />
      </Group>
      <Group title="Your data" footer={cloud ? `Only your recovery code opens a cloud backup. An exported file is a second copy to keep ${SAFE_PLACE}. Receipts are in neither.` : `Your data lives only on this ${DEVICE}, and deleting the app deletes it. ${HAS_CLOUD ? 'Turn on Cloud Backup, or export' : 'Export'} a backup now and then and keep it ${SAFE_PLACE}. Receipts aren't part of it.`}>
        {HAS_CLOUD && <Row slim={<IoCloudOutline />} title="Cloud Backup" value={cloud && trouble && isLate(cloud, today) ? <span className="font-medium text-warn">Not working</span> : <span className="text-second">{EVERY.find((e) => e.id === cloud?.every)?.label ?? 'Off'}</span>} onClick={() => push('cloud')} chevron />}
        <Row slim={<IoGridOutline />} title="Export to Excel" value={<span className="text-sub text-second">Month or year</span>} onClick={() => setExcel(true)} chevron />
        <Row slim={<IoReceiptOutline />} title="Receipts" value={count(totalOf(useReceipts()).count)} onClick={() => push('receipts')} chevron />
        <Row slim={<IoShareOutline />} title="Export Backup" value={<span className="text-sub text-second">{settings.lastBackupAt ? `Last ${shortDate(todayISO(new Date(settings.lastBackupAt)), today)}` : 'Never'}</span>} onClick={() => void exportBackup()} />
        <Row slim={<IoDownloadOutline />} title="Import Backup" onClick={() => file.current?.click()} />
      </Group>
      {mouse && <Group title="Keyboard">{SHORTCUTS.map(({ keys, what }) => <Row key={what} title={what} value={<span className="flex gap-1.5">{keys.map((k) => <kbd key={k} className="flex min-w-7 items-center justify-center rounded-[8px] bg-fill px-2 py-0.5 text-sub font-medium">{k}</kbd>)}</span>} />)}</Group>}
      </div>
      <input ref={file} type="file" accept=".json,application/json" aria-label="Backup file" hidden onChange={(e: any) => void importFile(e.target)} />
      <p className="text-center text-foot text-second wide:mt-6">Kharchly {__VERSION__} made with Love and Claude</p>
      {budgetOpen && <BudgetSheet onClose={() => setBudgetOpen(false)} />}
      {unspentOpen && <UnspentSheet onClose={() => setUnspentOpen(false)} />}
      {excel && <ExcelSheet onClose={() => setExcel(false)} />}
    </Page>
  );
}

export function BudgetSheet({ onClose }: { onClose: () => void }) {
  const { today, data } = useStore();
  const now = budgetFor(data.settings.budgets, monthOf(today));
  return (
    <AmountSheet title="Monthly Budget" start={now ?? 0} allowZero={now !== null} onClose={onClose}
      hint={`Applies from ${monthName(monthOf(today))} and repeats every month until you change it.`}
      action={(amount) => (amount > 0 ? `Set ${formatINR(amount)}` : now !== null ? 'Remove Budget' : 'Enter an amount')} save={(amount) => void setBudget(amount)} />
  );
}

const ExcelSheet = ({ onClose }: { onClose: () => void }) => <Sheet title="Export to Excel" onClose={onClose}><SheetBody><ExcelBody /></SheetBody></Sheet>;
/** Picks a month or a year, says what's in it, and hands over the spreadsheet. */
function ExcelBody() {
  const { today, data } = useStore();
  const close = useCloseSheet();
  const [kind, setKind] = useState<'month' | 'year'>('month');
  const [month, setMonth] = useState(monthOf(today));
  const now = monthOf(today), first = firstMonth(data.entries, now);
  const step = kind === 'month' ? 1 : 12;
  const span = kind === 'month' ? month : month.slice(0, 4);
  const move = (by: number) => setMonth((m) => { const next = shiftMonth(m, by * step); return next < first ? first : next > now ? now : next; });
  const edge = (m: string) => (kind === 'month' ? m : m.slice(0, 4));
  const n = countIn(data.entries, span);
  const arrow = 'flex size-12 items-center justify-center text-[21px] active:opacity-40 disabled:opacity-25';
  return (
    <>
      <Segmented label="How much to export" value={kind} options={[{ id: 'month', label: 'One month' }, { id: 'year', label: 'Whole year' }]} onChange={setKind} />
      <div className="card my-4 flex items-center justify-between rounded-[26px] px-1.5 py-2.5">
        <button type="button" className={arrow} disabled={span <= edge(first)} aria-label={`Earlier ${kind}`} onClick={() => move(-1)}><IoChevronBack aria-hidden /></button>
        <p aria-live="polite" className="text-center"><span className="block text-section font-bold tracking-[-0.02em]">{spanLabel(span)}</span><span className="block text-sub text-second">{n === 0 ? 'No expenses' : `${n} ${n === 1 ? 'expense' : 'expenses'}`}</span></p>
        <button type="button" className={arrow} disabled={span >= edge(now)} aria-label={`Later ${kind}`} onClick={() => move(1)}><IoChevronForward aria-hidden /></button>
      </div>
      <p className="mb-4 px-2 text-center text-foot text-second">A summary by category, every expense, and money that came in or moved. The file isn't encrypted, so share it only with people you trust.</p>
      <div className="mb-3.5"><BigButton disabled={n === 0} onClick={() => void exportExcel(span).then((done) => { if (done) close(); })}>Export</BigButton></div>
    </>
  );
}
