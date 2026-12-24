import { useRef, useState } from 'react';
import { budgetFor } from '../lib/budget.ts';
import { monthName, monthOf, shortDate, todayISO } from '../lib/dates.ts';
import { useAccounts, useCategories } from '../lib/look.ts';
import { formatINR, paiseToTyped, typedToPaise } from '../lib/money.ts';
import { exportBackup, parseBackup, patchSettings, restore, setBudget, useStore } from '../lib/store.ts';
import { Group, MoneyField, Row, Switch } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { askConfirm, Sheet, SheetBody } from '../ui/Sheet.tsx';
import { toast } from '../ui/Toast.tsx';
import { useUI } from '../ui/nav.ts';
import { SaveButton } from './Goals.tsx';
import { InstallSheet, needsInstall } from './Welcome.tsx';

export function Settings() {
  const { today, data } = useStore();
  const { push } = useUI();
  const { settings } = data;
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [install, setInstall] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const budget = budgetFor(settings.budgets, monthOf(today));
  const count = (n: number) => <span className="text-second">{n || 'None'}</span>;

  const importFile = async (input: HTMLInputElement) => {
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    const parsed = parseBackup(await f.text());
    if (!parsed.ok) { await askConfirm({ title: "Couldn't import", message: parsed.error, confirm: 'OK', only: true }); return; }
    const made = parsed.exportedAt && !Number.isNaN(Date.parse(parsed.exportedAt)) ? ` from ${shortDate(todayISO(new Date(parsed.exportedAt)))}` : '';
    const n = parsed.data.entries.length;
    const ok = await askConfirm({
      title: 'Replace everything?', confirm: 'Replace', danger: true,
      message: `This backup${made} has ${n} ${n === 1 ? 'expense' : 'expenses'}. ${data.entries.length ? `Importing it replaces the ${data.entries.length} now on this iPhone, along with your goals and settings.` : 'Importing it replaces your current goals and settings.'}`,
    });
    if (!ok) return;
    toast((await restore(parsed.data)) ? 'Backup restored' : "Couldn't import the backup. Nothing was changed.");
  };

  return (
    <Page title="Settings">
      {needsInstall() && <Group footer="Expenses added in Safari don't move to the installed app."><Row tint title="Add Kharchly to Home Screen" onClick={() => setInstall(true)} chevron /></Group>}
      <Group title="Budget">
        <Row title="Monthly budget" value={<span className="text-second">{budget === null ? 'Not set' : formatINR(budget)}</span>} onClick={() => setBudgetOpen(true)} chevron />
        <Switch label="Hold back upcoming bills" detail="Keeps money for bills still due this month out of safe-to-spend" checked={settings.holdBills} onChange={(holdBills) => void patchSettings({ holdBills })} />
      </Group>
      <Group title="Expenses">
        <Row title="Recurring expenses" value={count(data.recurring.length)} onClick={() => push('recurring')} chevron />
        <Row title="Categories" value={count(useCategories().active.length)} onClick={() => push('categories')} chevron />
        <Row title="Bank accounts" value={count(useAccounts().active.length)} onClick={() => push('accounts')} chevron />
        <Switch label="Open with Quick Add" detail="Start on the number pad every time" checked={settings.openToAdd} onChange={(openToAdd) => void patchSettings({ openToAdd })} />
      </Group>
      <Group title="Backup" footer="Your data lives only on this iPhone, and deleting the app deletes it. Export a backup now and then, and save it to Files or iCloud Drive.">
        <Row tint title="Export Backup" value={<span className="text-sub text-second">{settings.lastBackupAt ? `Last ${shortDate(todayISO(new Date(settings.lastBackupAt)), today)}` : 'Never'}</span>} onClick={() => void exportBackup()} />
        <Row tint title="Import Backup" onClick={() => file.current?.click()} />
      </Group>
      <input ref={file} type="file" accept=".json,application/json" aria-label="Backup file" hidden onChange={(e: any) => void importFile(e.target)} />
      <p className="text-center text-foot text-second">Kharchly {__VERSION__}</p>
      {budgetOpen && <BudgetSheet onClose={() => setBudgetOpen(false)} />}
      {install && <InstallSheet onClose={() => setInstall(false)} />}
    </Page>
  );
}

export function BudgetSheet({ onClose }: { onClose: () => void }) {
  const { today, data } = useStore();
  const now = budgetFor(data.settings.budgets, monthOf(today));
  const [raw, setRaw] = useState(paiseToTyped(now ?? 0));
  return (
    <Sheet title="Monthly Budget" onClose={onClose} trailing={<SaveButton disabled={typedToPaise(raw) <= 0 && now === null} save={() => setBudget(typedToPaise(raw))} />}>
      <SheetBody>
        <Group footer={`Applies from ${monthName(monthOf(today))} and repeats every month until you change it.${now !== null ? ' Clear it to stop using a budget.' : ''}`}><MoneyField label="Budget" value={raw} onChange={setRaw} /></Group>
      </SheetBody>
    </Sheet>
  );
}
