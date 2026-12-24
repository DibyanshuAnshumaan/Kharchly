import { useState } from 'react';
import { IoAdd, IoCheckmark } from 'react-icons/io5';
import { nearDate, shortDate, type ISODate } from '../lib/dates.ts';
import { bgOf, colorName, useAccounts, useCategories } from '../lib/look.ts';
import { formatINR, paiseToTyped, typedToPaise } from '../lib/money.ts';
import { dueBetween, nextDue, repeatLabel, resume } from '../lib/recurring.ts';
import { addAccount, addCategory, deleteRecurring, newId, removeAccount, removeCategory, saveAccount, saveCategory, saveRecurring, useStore } from '../lib/store.ts';
import { COLORS, type Account, type Category, type Color, type Recurring, type Repeat } from '../lib/types.ts';
import { Badge, BigButton, Empty, Group, MoneyField, Row, SelectField, Switch, TextField } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { CategoryPicker, DatePill, PaymentPicker } from '../ui/Pickers.tsx';
import { askConfirm, GlassTextButton, Sheet, SheetBody, useCloseSheet } from '../ui/Sheet.tsx';
import { Glyph, ICONS } from '../ui/icons.tsx';
import { useUI } from '../ui/nav.ts';
import { SaveButton } from './Goals.tsx';

const AddRow = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <Row tint icon={<span className="flex size-[38px] shrink-0 items-center justify-center rounded-full bg-fill text-[22px] text-tint"><IoAdd aria-hidden /></span>} title={label} onClick={onClick} />
);
const toSettings = (back: () => void) => ({ label: 'Settings', go: back });

/** Closes the sheet from inside a list row once the action has gone through. */
function RemoveRow({ title, ask, run }: { title: string; ask: Parameters<typeof askConfirm>[0]; run: () => Promise<boolean> }) {
  const close = useCloseSheet();
  return <Group><Row danger title={title} onClick={async () => { if (await askConfirm(ask) && await run()) close(); }} /></Group>;
}

export function LookPicker({ icon, color, onIcon, onColor }: { icon: string; color: Color; onIcon: (v: string) => void; onColor: (v: Color) => void }) {
  return (
    <>
      <Group title="Colour">
        <div role="group" aria-label="Colour" className="grid grid-cols-8 justify-items-center px-2 py-2.5">
          {COLORS.map((c) => (
            <button key={c} type="button" aria-label={colorName[c]} aria-pressed={c === color} onClick={() => onColor(c)} className="flex h-11 w-full items-center justify-center">
              <span className={`flex size-[30px] items-center justify-center rounded-full text-[19px] text-white ${bgOf[c]}`}>{c === color && <IoCheckmark aria-hidden />}</span>
            </button>
          ))}
        </div>
      </Group>
      <Group title="Icon">
        <div role="group" aria-label="Icon" className="grid grid-cols-6 justify-items-center gap-y-1 px-2 py-2.5">
          {Object.entries(ICONS).map(([key, { label }]) => (
            <button key={key} type="button" aria-label={label} aria-pressed={key === icon} onClick={() => onIcon(key)}
              className={`flex size-11 items-center justify-center rounded-full text-[21px] transition-colors ${key === icon ? `${bgOf[color]} text-white` : 'text-label active:bg-press'}`}><Glyph name={key} /></button>
          ))}
        </div>
      </Group>
    </>
  );
}

// ---------- categories ----------
export function Categories() {
  const { back } = useUI();
  const { active } = useCategories();
  const [open, setOpen] = useState<Category | 'new' | null>(null);
  return (
    <Page title="Categories" back={toSettings(back)}>
      <Group>
        {active.map((c) => <Row key={c.id} icon={<Badge icon={c.icon} color={c.color} />} title={c.name} onClick={() => setOpen(c)} chevron />)}
        <AddRow label="New Category" onClick={() => setOpen('new')} />
      </Group>
      {open && <CategorySheet category={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
    </Page>
  );
}
export function CategorySheet({ category, onClose, onSaved }: { category?: Category | undefined; onClose: () => void; onSaved?: (id: string) => void }) {
  const { active } = useCategories();
  const [name, setName] = useState(category?.name ?? '');
  const [icon, setIcon] = useState(category?.icon ?? 'pricetag');
  const [color, setColor] = useState<Color>(category?.color ?? COLORS.find((c) => !active.some((a) => a.color === c)) ?? 'blue');
  const clean = name.trim();
  const taken = active.some((c) => c.id !== category?.id && c.name.toLowerCase() === clean.toLowerCase());
  const save = async () => {
    if (category) return saveCategory({ ...category, name: clean, icon, color });
    const made = await addCategory({ name: clean, icon, color });
    if (made) onSaved?.(made.id);
    return made !== null;
  };
  return (
    <Sheet tall title={category ? 'Edit Category' : 'New Category'} onClose={onClose} trailing={<SaveButton disabled={!clean || taken} save={save} />}>
      <SheetBody>
        <Group footer={taken ? <span className="text-danger">You already have a category called {clean}.</span> : undefined}><TextField label="Name" value={name} onChange={setName} placeholder="Recharge" maxLength={24} /></Group>
        <LookPicker icon={icon} color={color} onIcon={setIcon} onColor={setColor} />
        {category && active.length > 1 && (
          <RemoveRow title="Remove Category" run={() => removeCategory(category)}
            ask={{ title: `Remove “${category.name}”?`, message: 'Expenses already in it keep their category. You won’t see it when adding new ones.', confirm: 'Remove', danger: true }} />
        )}
      </SheetBody>
    </Sheet>
  );
}

// ---------- accounts ----------
export function Accounts() {
  const { back } = useUI();
  const { active } = useAccounts();
  const [open, setOpen] = useState<Account | 'new' | null>(null);
  return (
    <Page title="Bank Accounts" back={toSettings(back)}>
      <Group footer="Use any name you like, such as the bank's name. Never enter an account number.">
        {active.map((a) => <Row key={a.id} icon={<span className="flex size-[38px] shrink-0 items-center justify-center rounded-full bg-fill text-[19px]"><Glyph name="bank" /></span>} title={a.name} onClick={() => setOpen(a)} chevron />)}
        <AddRow label="Add Account" onClick={() => setOpen('new')} />
      </Group>
      {open && <AccountSheet account={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
    </Page>
  );
}
export function AccountSheet({ account, onClose, onSaved }: { account?: Account | undefined; onClose: () => void; onSaved?: (id: string) => void }) {
  const { active } = useAccounts();
  const [name, setName] = useState(account?.name ?? '');
  const clean = name.trim();
  const taken = active.some((a) => a.id !== account?.id && a.name.toLowerCase() === clean.toLowerCase());
  const save = async () => {
    if (account) return saveAccount({ ...account, name: clean });
    const made = await addAccount(clean);
    if (made) onSaved?.(made.id);
    return made !== null;
  };
  return (
    <Sheet title={account ? 'Edit Account' : 'Add Account'} onClose={onClose} trailing={<SaveButton disabled={!clean || taken} save={save} />}>
      <SheetBody>
        <Group footer={taken ? <span className="text-danger">You already have an account called {clean}.</span> : 'Just a name, such as the bank. Never an account number.'}><TextField label="Name" value={name} onChange={setName} placeholder="Savings" maxLength={24} /></Group>
        {account && (
          <RemoveRow title="Remove Account" run={() => removeAccount(account)}
            ask={{ title: `Remove “${account.name}”?`, message: 'Expenses already linked to it keep the name.', confirm: 'Remove', danger: true }} />
        )}
      </SheetBody>
    </Sheet>
  );
}

// ---------- recurring ----------
export function RecurringList() {
  const { back } = useUI();
  const { today, data } = useStore();
  const { find } = useCategories();
  const [open, setOpen] = useState<Recurring | 'new' | null>(null);
  const rules = data.recurring.map((r) => ({ r, next: nextDue(r, r.processedThrough) })).sort((a, b) => Number(a.r.paused) - Number(b.r.paused) || (a.next < b.next ? -1 : 1));
  return (
    <Page title="Recurring" back={toSettings(back)} trailing={rules.length ? <GlassTextButton onClick={() => setOpen('new')}>Add</GlassTextButton> : undefined}>
      {rules.length > 0 ? (
        <Group footer="Each one is added on its due date. If the app was closed, it's added the next time you open Kharchly.">
          {rules.map(({ r, next }) => {
            const c = find(r.categoryId);
            return <Row key={r.id} muted={r.paused} icon={<Badge icon={c.icon} color={c.color} />} title={r.name} subtitle={r.paused ? 'Paused' : `${repeatLabel(r.repeat)} · next ${nearDate(next, today)}`} value={formatINR(r.amount)} onClick={() => setOpen(r)} chevron />;
          })}
        </Group>
      ) : (
        <Empty icon="receipt" title="Never log rent twice">
          <p className="mb-5">Add rent, recharges and subscriptions once. Kharchly adds them on every due date.</p>
          <BigButton onClick={() => setOpen('new')}>Add Recurring Expense</BigButton>
        </Empty>
      )}
      {open && <RecurringSheet rule={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
    </Page>
  );
}

const PRESETS: { value: string; label: string; repeat: Repeat | null }[] = [
  { value: 'month', label: 'Monthly', repeat: { unit: 'month', every: 1 } },
  { value: 'week', label: 'Weekly', repeat: { unit: 'week', every: 1 } },
  { value: 'year', label: 'Yearly', repeat: { unit: 'year', every: 1 } },
  { value: 'd28', label: 'Every 28 days', repeat: { unit: 'days', every: 28 } },
  { value: 'd84', label: 'Every 84 days', repeat: { unit: 'days', every: 84 } },
  { value: 'custom', label: 'Custom', repeat: null },
];

function RecurringSheet({ rule, onClose }: { rule?: Recurring | undefined; onClose: () => void }) {
  const { today, data: { settings, accounts } } = useStore();
  const [name, setName] = useState(rule?.name ?? '');
  const [raw, setRaw] = useState(rule ? paiseToTyped(rule.amount) : '');
  const [categoryId, setCategoryId] = useState(rule?.categoryId ?? '');
  const [mode, setMode] = useState(rule?.mode ?? settings.lastMode);
  const [accountId, setAccountId] = useState(rule ? rule.accountId : settings.lastMode === 'cash' ? null : accounts.find((a) => a.id === settings.lastAccount[settings.lastMode as 'upi' | 'card'] && !a.archived)?.id ?? null);
  const [start, setStart] = useState<ISODate>(rule?.start ?? today);
  const [active, setActive] = useState(!(rule?.paused ?? false));
  const [preset, setPreset] = useState(() => (rule ? PRESETS.find((p) => p.repeat?.unit === rule.repeat.unit && p.repeat.every === rule.repeat.every)?.value ?? 'custom' : 'month'));
  const [every, setEvery] = useState(rule && rule.repeat.unit === 'days' ? String(rule.repeat.every) : '30');
  const repeat: Repeat = PRESETS.find((p) => p.value === preset)?.repeat ?? (rule && preset === 'custom' && rule.repeat.unit !== 'days' ? rule.repeat : { unit: 'days', every: Number(every) || 0 });
  const customDays = preset === 'custom' && repeat.unit === 'days';
  const valid = !!name.trim() && typedToPaise(raw) > 0 && !!categoryId && repeat.every >= 1;

  const draft: Recurring = {
    ...(rule ?? { id: '', createdAt: 0, processedThrough: null }), name: name.trim(), amount: typedToPaise(raw), categoryId, mode, accountId: mode === 'cash' ? null : accountId, start, repeat, paused: !active,
  };
  const final = rule?.paused && active ? resume(draft, today) : draft;
  let preview = '';
  if (repeat.every >= 1) {
    const now = active ? dueBetween(final, final.processedThrough, today) : [];
    const next = nextDue(final, final.processedThrough !== null && final.processedThrough > today ? final.processedThrough : today);
    const after = [nextDue(final, next)]; after.push(nextDue(final, after[0]!));
    const adds = now.length === 0 ? '' : now.length === 1 ? (now[0] === today ? 'Adds one expense now, for today. ' : `Adds one expense now, for ${nearDate(now[0]!, today)}. `) : `Adds ${now.length} expenses now, from ${nearDate(now[0]!, today)} to ${nearDate(now.at(-1)!, today)}. `;
    preview = active ? `${adds}Next on ${nearDate(next, today)}, then ${after.map((d) => nearDate(d, today)).join(' and ')}.` : 'Paused. Nothing is added until you turn it back on.';
  }
  return (
    <Sheet tall title={rule ? 'Edit Recurring' : 'New Recurring'} onClose={onClose}
      trailing={<SaveButton disabled={!valid} save={() => saveRecurring(rule ? final : { ...final, id: newId(), createdAt: Date.now() })} />}>
      <SheetBody>
        <Group>
          <TextField label="Name" value={name} onChange={setName} placeholder="Rent" />
          <MoneyField label="Amount" value={raw} onChange={setRaw} />
        </Group>
        <Group title="Schedule" footer={preview}>
          <Row title={rule ? 'Due date' : 'First due date'} value={<DatePill value={start} onChange={setStart} label="First due date" format={(d) => shortDate(d)} />} />
          <SelectField label="Repeats" value={preset} options={PRESETS.map(({ value, label }) => ({ value, label }))} onChange={setPreset} />
          {customDays && (
            <label className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2">
              <span>Number of days</span>
              <input type="text" inputMode="numeric" value={every} onChange={(e: any) => setEvery(e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 3))} placeholder="30" className="min-h-11 w-20 bg-transparent text-right outline-none" />
            </label>
          )}
        </Group>
        <h3 className="px-4 pb-1.5 text-sub font-semibold text-second">Category</h3>
        <div className="mb-5"><CategoryPicker value={categoryId} onChange={setCategoryId} /></div>
        <h3 className="px-4 pb-1.5 text-sub font-semibold text-second">Paid with</h3>
        <div className="mb-5"><PaymentPicker mode={mode} accountId={accountId} onChange={(m, a) => { setMode(m); setAccountId(a); }} /></div>
        {rule && (
          <>
            <Group footer="Changes apply to future expenses. Ones already added stay as they are."><Switch label="Add automatically" checked={active} onChange={setActive} /></Group>
            <RemoveRow title="Delete Recurring Expense" run={() => deleteRecurring(rule.id)}
              ask={{ title: `Delete “${rule.name}”?`, message: 'No more will be added. Expenses it already added stay in History.', confirm: 'Delete', danger: true }} />
          </>
        )}
      </SheetBody>
    </Sheet>
  );
}
