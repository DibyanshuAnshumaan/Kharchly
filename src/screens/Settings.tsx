import { useRef, useState } from 'react';
import { HAS_CLOUD, useCloudNow } from '../lib/autobackup.ts';
import { budgetFor } from '../lib/budget.ts';
import { isLate } from '../lib/cloud.ts';
import { monthName, monthOf, shortDate, todayISO } from '../lib/dates.ts';
import { useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { exportBackup, getState, parseBackup, patchSettings, restore, setBudget, useStore } from '../lib/store.ts';
import { EVERY, type Theme } from '../lib/types.ts';
import { Group, Row, Segmented, Switch } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { askConfirm } from '../ui/Sheet.tsx';
import { toast } from '../ui/Toast.tsx';
import { useBack, useUI } from '../ui/nav.ts';
import { BIO } from './Lock.tsx';
import { AmountSheet } from './Amount.tsx';
import { InstallSheet, needsInstall } from './Welcome.tsx';

const THEMES: { id: Theme; label: string }[] = [{ id: 'system', label: 'Automatic' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }];

/** Checks a chosen backup file, asks, and restores it. */
export async function importFile(input: HTMLInputElement): Promise<boolean> {
  const f = input.files?.[0];
  input.value = '';
  if (!f) return false;
  const parsed = parseBackup(await f.text());
  if (!parsed.ok) { await askConfirm({ title: "Couldn't import", message: parsed.error, confirm: 'OK', only: true }); return false; }
  const made = parsed.exportedAt && !Number.isNaN(Date.parse(parsed.exportedAt)) ? ` from ${shortDate(todayISO(new Date(parsed.exportedAt)))}` : '';
  const n = parsed.data.entries.length, here = getState().data.entries.length;
  const ok = await askConfirm({
    title: 'Replace everything?', confirm: 'Replace', danger: true,
    message: `This backup${made} has ${n} ${n === 1 ? 'expense' : 'expenses'}. ${here ? `Importing it replaces the ${here} now on this iPhone, along with your accounts, goals and settings.` : 'Importing it replaces your current accounts, goals and settings.'}`,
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
  const [install, setInstall] = useState(false);
  const { trouble } = useCloudNow();
  const { cloud } = settings;
  const file = useRef<HTMLInputElement>(null);
  const budget = budgetFor(settings.budgets, monthOf(today));
  const count = (n: number) => <span className="text-second">{n || 'None'}</span>;

  return (
    <Page title="Settings" back={useBack()}>
      {needsInstall() && <Group footer="Expenses added in Safari don't move to the installed app."><Row tint title="Add Kharchly to Home Screen" onClick={() => setInstall(true)} chevron /></Group>}
      <Group title="Budget">
        <Row title="Monthly budget" value={<span className="text-second">{budget === null ? 'Not set' : formatINR(budget)}</span>} onClick={() => setBudgetOpen(true)} chevron />
        <Switch label="Hold back upcoming bills" detail="Keeps money for bills still due this month out of safe-to-spend" checked={settings.holdBills} onChange={(holdBills) => void patchSettings({ holdBills })} />
      </Group>
      <Group title="Expenses">
        <Row title="Recurring expenses" value={count(data.recurring.length)} onClick={() => push('recurring')} chevron />
        <Row title="Categories" value={count(useCategories().active.length)} onClick={() => push('categories')} chevron />
        <Switch label="Open with Quick Add" detail="Start on the number pad every time" checked={settings.openToAdd} onChange={(openToAdd) => void patchSettings({ openToAdd })} />
      </Group>
      <Group title="Appearance" footer={settings.theme === 'system' ? 'Automatic follows your iPhone.' : undefined}><div className="p-2"><Segmented label="Appearance" value={settings.theme} options={THEMES} onChange={(theme) => void patchSettings({ theme })} /></div></Group>
      <Group title="Privacy"><Row title="App Lock" value={<span className="text-second">{!settings.lock ? 'Off' : [settings.lock.passkey && BIO, settings.lock.pin && 'PIN'].filter(Boolean).join(' and ')}</span>} onClick={() => push('lock')} chevron /><Row title="How your data is handled" onClick={() => push('privacy')} chevron /></Group>
      <Group title="Backup" footer={cloud ? 'Only your recovery code opens a cloud backup. An exported file is a second copy to keep in Files or iCloud Drive.' : HAS_CLOUD ? 'Your data lives only on this iPhone, and deleting the app deletes it. Turn on Cloud Backup, or export a backup now and then and save it to Files or iCloud Drive.' : 'Your data lives only on this iPhone, and deleting the app deletes it. Export a backup now and then, and save it to Files or iCloud Drive.'}>
        {HAS_CLOUD && <Row title="Cloud Backup" value={cloud && trouble && isLate(cloud, today) ? <span className="font-medium text-warn">Not working</span> : <span className="text-second">{EVERY.find((e) => e.id === cloud?.every)?.label ?? 'Off'}</span>} onClick={() => push('cloud')} chevron />}
        <Row tint title="Export Backup" value={<span className="text-sub text-second">{settings.lastBackupAt ? `Last ${shortDate(todayISO(new Date(settings.lastBackupAt)), today)}` : 'Never'}</span>} onClick={() => void exportBackup()} />
        <Row tint title="Import Backup" onClick={() => file.current?.click()} />
      </Group>
      <input ref={file} type="file" accept=".json,application/json" aria-label="Backup file" hidden onChange={(e: any) => void importFile(e.target)} />
      <p className="text-center text-foot text-second">Kharchly {__VERSION__} made with Love and Claude</p>
      {budgetOpen && <BudgetSheet onClose={() => setBudgetOpen(false)} />}
      {install && <InstallSheet onClose={() => setInstall(false)} />}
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
