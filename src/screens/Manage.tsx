import { useState } from 'react';
import { IoAdd, IoCheckmark } from 'react-icons/io5';
import { settleOld, statusOf } from '../lib/bills.ts';
import { budgetFor, limitsIn, withBudget } from '../lib/budget.ts';
import { monthName, monthOf, nearDate, shortDate, type ISODate } from '../lib/dates.ts';
import { atOf, bgOf, colorName, useAccounts, useCategories } from '../lib/look.ts';
import { formatINR, paiseToTyped, typedToPaise } from '../lib/money.ts';
import { everyday } from '../lib/trips.ts';
import { dueBetween, nextDue, repeatLabel, resume } from '../lib/recurring.ts';
import { addAccount, addCategory, deleteRecurring, newId, removeAccount, editAccount, removeCategory, saveCategory, saveRecurring, useStore } from '../lib/store.ts';
import { canPay, COLORS, FACES, isCard, KINDS, type Account, type AccountKind, type CardInfo, type Category, type Color, type Mode, type Recurring, type Repeat } from '../lib/types.ts';
import { Badge, BigButton, Empty, Group, MoneyField, Row, SelectField, StateLabel, Switch, TextField, Well } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { CategoryPicker, DatePill, PaymentPicker } from '../ui/Pickers.tsx';
import { askConfirm, GlassTextButton, Sheet, SheetBody, useCloseSheet } from '../ui/Sheet.tsx';
import { Glyph, ICONS } from '../ui/icons.tsx';
import { useBack } from '../ui/nav.ts';
import { AmountSheet } from './Amount.tsx';
import { useBill } from './Bills.tsx';
import { SaveButton } from './Goals.tsx';

export const AddRow = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <Row tint icon={<Well><IoAdd className="text-[22px]" aria-hidden /></Well>} title={label} onClick={onClick} />
);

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
              <span className={`flex size-[30px] items-center justify-center liquid rounded-full text-[19px] text-oncolor ${bgOf[c]}`}>{c === color && <IoCheckmark aria-hidden />}</span>
            </button>
          ))}
        </div>
      </Group>
      <Group title="Icon">
        <div role="group" aria-label="Icon" className="grid grid-cols-6 justify-items-center gap-y-1 px-2 py-2.5">
          {Object.entries(ICONS).map(([key, { label }]) => (
            <button key={key} type="button" aria-label={label} aria-pressed={key === icon} onClick={() => onIcon(key)}
              className={`flex size-11 items-center justify-center rounded-full text-[21px] transition-colors ${key === icon ? `liquid ${bgOf[color]} text-oncolor` : 'text-label active:bg-press'}`}><Glyph name={key} /></button>
          ))}
        </div>
      </Group>
    </>
  );
}

// ---------- categories ----------
export function Categories() {
  const { active } = useCategories();
  const { today, data } = useStore();
  const limits = limitsIn(active, everyday(data), monthOf(today));
  const [open, setOpen] = useState<Category | 'new' | null>(null);
  return (
    <Page title="Categories" back={useBack()}>
      <Group footer="Tap a category to give it a monthly limit.">
        {active.map((c) => { const l = limits.find((x) => x.category.id === c.id); return <Row key={c.id} icon={<Badge icon={c.icon} color={c.color} />} title={c.name} subtitle={l && `${formatINR(l.spent)} of ${formatINR(l.limit)}`} onClick={() => setOpen(c)} chevron />; })}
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
  const month = monthOf(useStore().today);
  const [limit, setLimit] = useState(budgetFor(category?.limits ?? [], month));
  const [limiting, setLimiting] = useState(false);
  const clean = name.trim();
  const taken = active.some((c) => c.id !== category?.id && c.name.toLowerCase() === clean.toLowerCase());
  const save = async () => {
    const old = category?.limits ?? [];
    const limits = limit === budgetFor(old, month) ? old : withBudget(old, month, limit ?? 0);
    if (category) return saveCategory({ ...category, name: clean, icon, color, limits });
    const made = await addCategory({ name: clean, icon, color, limits });
    if (made) onSaved?.(made.id);
    return made !== null;
  };
  return (
    <Sheet tall title={category ? 'Edit Category' : 'New Category'} onClose={onClose} trailing={<SaveButton disabled={!clean || taken} save={save} />}>
      <SheetBody>
        <Group footer={taken ? <span className="text-danger">You already have a category called {clean}.</span> : undefined}><TextField label="Name" value={name} onChange={setName} placeholder="Recharge" maxLength={24} /></Group>
        <Group footer="Kharchly tells you when 80% is used, and when you go over."><Row title="Monthly limit" value={<span className="text-second">{limit === null ? 'None' : formatINR(limit)}</span>} onClick={() => setLimiting(true)} chevron /></Group>
        <LookPicker icon={icon} color={color} onIcon={setIcon} onColor={setColor} />
        {category && active.length > 1 && (
          <RemoveRow title="Remove Category" run={() => removeCategory(category)}
            ask={{ title: `Remove “${category.name}”?`, message: 'Expenses already in it keep their category. You won’t see it when adding new ones.', confirm: 'Remove', danger: true }} />
        )}
        {limiting && (
          <AmountSheet title="Monthly Limit" start={limit ?? 0} allowZero={limit !== null} onClose={() => setLimiting(false)}
            hint={`Applies from ${monthName(month)} and repeats every month until you change it.`}
            action={(amount) => (amount > 0 ? `Set ${formatINR(amount)}` : limit !== null ? 'Remove Limit' : 'Enter an amount')} save={(amount) => setLimit(amount || null)} />
        )}
      </SheetBody>
    </Sheet>
  );
}

// ---------- accounts ----------
export function AccountList({ title }: { title?: string }) {
  const { active } = useAccounts();
  const [open, setOpen] = useState<Account | 'new' | null>(null);
  return (
    <>
      <Group {...(title ? { title } : {})} footer="Use any name you like, such as the bank's name. Never enter an account number.">
        {active.map((a) => <Row key={a.id} icon={<Well at={isCard(a) ? atOf.magenta : atOf.violet}><Glyph name={isCard(a) ? 'card' : 'bank'} /></Well>} title={a.name} subtitle={KINDS.find((k) => k.id === a.kind)?.label} onClick={() => setOpen(a)} chevron />)}
        <AddRow label="Add Account" onClick={() => setOpen('new')} />
      </Group>
      {open && <AccountSheet account={open === 'new' ? undefined : open} onClose={() => setOpen(null)} />}
    </>
  );
}
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
const MONTH_DAYS = [{ value: '', label: 'Not set' }, ...Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: i === 30 ? 'Last day' : ordinal(i + 1) }))];

export function AccountSheet({ account, kind: first = 'savings', onClose, onSaved }: { account?: Account | undefined; kind?: AccountKind; onClose: () => void; onSaved?: (id: string) => void }) {
  const { active } = useAccounts();
  const [balance, setNewBalance] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const [name, setName] = useState(account?.name ?? '');
  const [kind, setKind] = useState<AccountKind | null>(account ? account.kind : first);
  const card = kind === 'credit', cards = active.filter(isCard);
  const fresh = !account || isCard(account) !== card; // a new account, or one whose balance now means something else
  const clean = name.trim();
  const taken = active.some((a) => a.id !== account?.id && a.name.toLowerCase() === clean.toLowerCase());
  const signed = balance === null ? null : card ? -balance : balance; // money owed is kept as a negative balance
  const [info, setInfo] = useState<CardInfo>(account?.card ?? { limit: null, statementDay: null, dueDay: null });
  const [limiting, setLimiting] = useState(false);
  const details = card && (info.limit !== null || info.statementDay !== null || info.dueDay !== null || info.look) ? info : null;
  const save = async () => {
    if (account) return editAccount(account, clean, kind, signed, details);
    const made = await addAccount(clean, kind ?? 'savings', signed, details);
    if (made) onSaved?.(made.id);
    return made !== null;
  };
  return (
    <Sheet tall title={account ? (card ? 'Edit Credit Card' : 'Edit Account') : card ? 'Add Credit Card' : 'Add Account'} onClose={onClose} trailing={<SaveButton disabled={!clean || taken} save={save} />}>
      <SheetBody>
        <Group footer={taken ? <span className="text-danger">You already have an account called {clean}.</span> : 'Just a name, such as the bank. Never an account or card number.'}>
          <TextField label="Name" value={name} onChange={setName} placeholder={card ? 'Rewards Card' : 'Savings'} maxLength={24} />
          <SelectField label="Type" value={kind ?? ''} options={[...(kind === null ? [{ value: '', label: 'Choose' }] : []), ...KINDS.map((k) => ({ value: k.id, label: k.label }))]} onChange={(v) => { setKind((v || null) as AccountKind | null); setNewBalance(null); }} />
        </Group>
        {fresh && (
          <Group footer={card ? 'Optional. What you still have to pay on the card. Using it raises this, and paying its bill from your bank lowers it.' : 'Optional. Kharchly keeps count from there: expenses lower it, and money in raises it.'}>
            <Row title={card ? 'Owed now' : 'Balance now'} value={<span className="text-second">{balance === null && !card ? 'Not set' : formatINR(balance ?? 0)}</span>} onClick={() => setAsking(true)} chevron />
          </Group>
        )}
        {card && (
          <Group title="Limit and due dates" footer="All optional. You'll find them on the card's last statement. Kharchly then shows how much of the limit is used, and what to pay by when.">
            <Row title="Credit limit" value={<span className="text-second">{info.limit === null ? 'Not set' : formatINR(info.limit)}</span>} onClick={() => setLimiting(true)} chevron />
            <SelectField label="Statement comes on" value={String(info.statementDay ?? '')} options={MONTH_DAYS} onChange={(v) => setInfo({ ...info, statementDay: Number(v) || null })} />
            <SelectField label="Payment due on" value={String(info.dueDay ?? '')} options={MONTH_DAYS} onChange={(v) => setInfo({ ...info, dueDay: Number(v) || null })} />
          </Group>
        )}
        {card && <Group title="Look"><FacePicker value={info.look ?? FACES[Math.max(0, account ? cards.indexOf(account) : cards.length) % 3]!.id} onChange={(look) => setInfo({ ...info, look })} /></Group>}
        {limiting && <AmountSheet title="Credit Limit" start={info.limit ?? 0} allowZero={info.limit !== null} onClose={() => setLimiting(false)} hint="The most you can owe on the card." action={(amount) => (amount ? `Set ${formatINR(amount)}` : info.limit !== null ? 'Remove Limit' : 'Enter an amount')} save={(amount) => setInfo({ ...info, limit: amount || null })} />}
        {asking && <AmountSheet title={card ? 'Owed Now' : 'Balance Now'} start={balance ?? 0} allowZero onClose={() => setAsking(false)} hint={card ? 'What you owe on the card right now.' : 'What the account holds right now.'} action={(amount) => `Set to ${formatINR(amount)}`} save={setNewBalance} />}
        {account && (
          <RemoveRow title={card ? 'Remove Card' : 'Remove Account'} run={() => removeAccount(account)}
            ask={{ title: `Remove “${account.name}”?`, message: 'Expenses already linked to it keep the name.', confirm: 'Remove', danger: true }} />
        )}
      </SheetBody>
    </Sheet>
  );
}

/** Nine small cards to choose from. */
const FacePicker = ({ value, onChange }: { value: string; onChange: (id: string) => void }) => (
  <fieldset className="grid min-w-0 grid-cols-3 gap-x-2 gap-y-2.5 p-3">
    <legend className="sr-only">Look</legend>
    {FACES.map((f) => (
      <label key={f.id} className="relative flex flex-col items-center gap-1.5 rounded-[16px] pb-1 has-focus-visible:outline-3 has-focus-visible:outline-tint">
        <input type="radio" name="face" aria-label={f.label} checked={f.id === value} onChange={() => onChange(f.id)} className="peer absolute inset-0 opacity-0" />
        <span aria-hidden className="w-full rounded-[15px] border-2 border-transparent p-[3px] peer-checked:border-tint"><span className={`face face-${f.id} flex aspect-[1.55] items-center justify-center rounded-[10px] text-[20px] text-white`}>{f.id === value && <IoCheckmark />}</span></span>
        <span aria-hidden className="text-foot text-second peer-checked:font-semibold peer-checked:text-label">{f.label}</span>
      </label>
    ))}
  </fieldset>
);

// ---------- recurring ----------
export function RecurringList() {
  const { today, data } = useStore();
  const { find } = useCategories();
  const [adding, setAdding] = useState(false);
  const bill = useBill();
  const rules = data.recurring.map((r) => ({ r, ...statusOf(r, data.entries, today) })).sort((a, b) => Number(a.r.paused) - Number(b.r.paused) || (a.due < b.due ? -1 : 1));
  return (
    <Page title="Recurring" back={useBack()} trailing={rules.length ? <GlassTextButton onClick={() => setAdding(true)}>Add</GlassTextButton> : undefined}>
      {rules.length > 0 ? (
        <Group footer="Tap one to log its payment early, skip it once, or change it. If the app was closed on a due date, the expense is added the next time you open Kharchly.">
          {rules.map(({ r, state, due }) => {
            const c = find(r.categoryId);
            return <Row key={r.id} muted={r.paused} icon={<Badge icon={c.icon} color={c.color} />} title={r.name} subtitle={r.paused ? repeatLabel(r.repeat) : `${repeatLabel(r.repeat)}, ${state === 'overdue' ? 'since' : 'next'} ${nearDate(due, today)}`} value={<><span className="block">{formatINR(r.amount)}</span><StateLabel state={state} /></>} onClick={() => bill.show(r)} chevron />;
          })}
        </Group>
      ) : (
        <Empty icon="receipt" title="Never log rent twice">
          <p className="mb-5">Add rent, recharges and subscriptions once. Kharchly adds them on every due date, or reminds you here until you've paid.</p>
          <BigButton onClick={() => setAdding(true)}>Add Recurring Expense</BigButton>
        </Empty>
      )}
      {adding && <RecurringSheet onClose={() => setAdding(false)} />}
      {bill.view}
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

const DAY_CHOICES = Array.from({ length: 365 }, (_, i) => ({ value: String(i + 1), label: i === 0 ? '1 day' : `${i + 1} days` }));

const WHO = [{ value: 'auto', label: 'Add it for me' }, { value: 'wait', label: 'Wait until I pay' }];

export function RecurringSheet({ rule, onClose }: { rule?: Recurring | undefined; onClose: () => void }) {
  const { today, data: { settings, accounts } } = useStore();
  const [name, setName] = useState(rule?.name ?? '');
  const [raw, setRaw] = useState(rule ? paiseToTyped(rule.amount) : '');
  const [categoryId, setCategoryId] = useState(rule?.categoryId ?? '');
  const [mode, setMode] = useState(rule?.mode ?? settings.lastMode);
  const [accountId, setAccountId] = useState(rule ? rule.accountId : settings.lastMode === 'cash' ? null : accounts.find((a) => a.id === settings.lastAccount[settings.lastMode as Exclude<Mode, 'cash'>] && !a.archived && canPay(settings.lastMode, a))?.id ?? null);
  const [start, setStart] = useState<ISODate>(rule?.start ?? today);
  const [paused, setPaused] = useState(rule?.paused ?? false);
  const [auto, setAuto] = useState(rule?.auto ?? true);
  const [preset, setPreset] = useState(() => (rule ? PRESETS.find((p) => p.repeat?.unit === rule.repeat.unit && p.repeat.every === rule.repeat.every)?.value ?? 'custom' : 'month'));
  const [every, setEvery] = useState(rule && rule.repeat.unit === 'days' ? String(rule.repeat.every) : '30');
  const repeat: Repeat = PRESETS.find((p) => p.value === preset)?.repeat ?? (rule && preset === 'custom' && rule.repeat.unit !== 'days' ? rule.repeat : { unit: 'days', every: Number(every) || 0 });
  const customDays = preset === 'custom' && repeat.unit === 'days';
  const valid = !!name.trim() && typedToPaise(raw) > 0 && !!categoryId && repeat.every >= 1;

  const draft: Recurring = {
    ...(rule ?? { id: '', createdAt: 0, processedThrough: null }), name: name.trim(), amount: typedToPaise(raw), categoryId, mode, accountId: mode === 'cash' ? null : accountId, start, repeat, paused, auto,
  };
  const final = rule?.paused && !paused ? resume(draft, today) : rule || repeat.every < 1 ? draft : settleOld(draft, today);
  let preview = '';
  if (paused) preview = 'Paused. Nothing is added or due until you turn this off.';
  else if (repeat.every >= 1) {
    const open = dueBetween(final, final.processedThrough, today);
    const next = nextDue(final, final.processedThrough !== null && final.processedThrough > today ? final.processedThrough : today);
    const after = [nextDue(final, next)]; after.push(nextDue(final, after[0]!));
    const near = (d: ISODate) => nearDate(d, today);
    const from = open.length > 1 ? `, from ${near(open[0]!)} to ${near(open.at(-1)!)}` : '';
    const now = open.length === 0 ? ''
      : !auto ? (open[0] === today ? 'Due today. ' : `Due since ${near(open[0]!)}. `)
      : open.length > 1 ? `Adds ${open.length} expenses now${from}. ` : open[0] === today ? 'Adds one expense now, for today. ' : `Adds one expense now, for ${near(open[0]!)}. `;
    preview = `${now}Next on ${near(next)}, then ${after.map(near).join(' and ')}.`;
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
          {customDays && <SelectField label="Every" value={every} options={DAY_CHOICES} onChange={setEvery} />}
          <SelectField label="On the due date" value={auto ? 'auto' : 'wait'} options={WHO} onChange={(v) => setAuto(v === 'auto')} />
        </Group>
        <h3 className="px-4 pb-1.5 text-sub font-semibold text-second">Category</h3>
        <div className="mb-5"><CategoryPicker value={categoryId} onChange={setCategoryId} /></div>
        <h3 className="px-4 pb-1.5 text-sub font-semibold text-second">Paid with</h3>
        <div className="mb-5"><PaymentPicker mode={mode} accountId={accountId} onChange={(m, a) => { setMode(m); setAccountId(a); }} /></div>
        {rule && (
          <>
            <Group footer="Changes apply to future expenses. Ones already added stay as they are."><Switch label="Paused" checked={paused} onChange={setPaused} /></Group>
            <RemoveRow title="Delete Recurring Expense" run={() => deleteRecurring(rule.id)}
              ask={{ title: `Delete “${rule.name}”?`, message: 'No more will be added. Expenses it already added stay in History.', confirm: 'Delete', danger: true }} />
          </>
        )}
      </SheetBody>
    </Sheet>
  );
}
