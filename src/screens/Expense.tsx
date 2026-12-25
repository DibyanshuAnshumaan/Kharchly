import { useCallback, useMemo, useRef, useState } from 'react';
import { IoPeopleOutline, IoRepeat, IoTrashOutline } from 'react-icons/io5';
import { nextOpen, pay as payBill, statusOf, suggest, targetOf, type Match } from '../lib/bills.ts';
import { clockTime, nearDate, type ISODate } from '../lib/dates.ts';
import { formatINR } from '../lib/money.ts';
import { sharesFor, splitOf } from '../lib/people.ts';
import { repeatLabel } from '../lib/recurring.ts';
import { deleteEntry, saveExpense, useStore } from '../lib/store.ts';
import { canPay, type Data, type Entry, type Mode, type Person, type Recurring } from '../lib/types.ts';
import { AmountDisplay, AmountPad, useAmount, useTypedKeys } from '../ui/AmountPad.tsx';
import { BigButton, StateLabel } from '../ui/List.tsx';
import { CategoryPicker, PaymentPicker, WhenPill } from '../ui/Pickers.tsx';
import { askChoice, RoundButton, Sheet, useCloseSheet } from '../ui/Sheet.tsx';
import { LinkSheet, targetText } from './Bills.tsx';
import { SplitSheet } from './Split.tsx';

export function ExpenseSheet({ entry, bill, onClose }: { entry?: Entry | undefined; bill?: Recurring | undefined; onClose: () => void }) {
  return (
    <Sheet tall title={entry ? 'Edit Expense' : bill ? 'Log Payment' : 'New Expense'} onClose={onClose} trailing={entry ? <DeleteButton entry={entry} /> : undefined}>
      <ExpenseForm entry={entry} bill={bill} />
    </Sheet>
  );
}
function DeleteButton({ entry }: { entry: Entry }) {
  const close = useCloseSheet();
  return <RoundButton danger label="Delete" onClick={() => { close(); void deleteEntry(entry); }}><IoTrashOutline aria-hidden /></RoundButton>;
}

function ExpenseForm({ entry, bill }: { entry: Entry | undefined; bill: Recurring | undefined }) {
  const close = useCloseSheet();
  const { today, data } = useStore();
  const { settings, accounts } = data;
  const from = entry ?? bill;
  const accountFor = (mode: Mode) => {
    const can = accounts.filter((a) => !a.archived && canPay(mode, a)).sort((a, b) => a.order - b.order);
    return mode === 'cash' ? null : can.find((a) => a.id === settings.lastAccount[mode])?.id ?? can[0]?.id ?? null;
  };
  const { raw, untouched, press, clear, amount } = useAmount(from?.amount ?? 0);
  const [categoryId, setCategoryId] = useState(from?.categoryId ?? '');
  const [note, setNote] = useState(entry?.note ?? bill?.name ?? '');
  const [when, setWhen] = useState(() => (entry ? { date: entry.date, time: entry.time } : { date: today, time: clockTime() as string | null }));
  const [pay, setPay] = useState(() => (from ? { mode: from.mode, accountId: from.accountId }
    : { mode: settings.lastMode, accountId: accountFor(settings.lastMode) }));
  const choosePay = useCallback((mode: Mode, accountId: string | null) => setPay({ mode, accountId }), []);
  const [split, setSplit] = useState(() => splitOf(entry?.amount ?? 0, entry?.shares ?? []));
  const [newPeople, setNewPeople] = useState<Person[]>([]);
  const [splitting, setSplitting] = useState(false);
  const shares = split.people.length ? sharesFor(amount, split) : [];
  const ready = amount > 0 && categoryId !== '' && shares !== null;

  // The recurring expense this pays. A new expense that looks like one is asked about when it's saved.
  const [choice, setChoice] = useState<string | null | undefined>(bill ? bill.id : entry ? entry.link?.ruleId ?? null : undefined);
  const [choosing, setChoosing] = useState(false);
  const rule = choice ? data.recurring.find((r) => r.id === choice) : undefined;
  const kept = entry?.link && entry.link.ruleId === rule?.id;
  const target = useMemo(() => (rule && !kept ? targetOf(rule, when.date, data.entries.filter((e) => e.id !== entry?.id)) : null), [rule, kept, when.date, data.entries]);
  const automatic = !!entry?.recurringId && !entry.link; // added by the app for its bill already
  const canLink = rule || (entry && !automatic && data.recurring.some((r) => !r.paused));

  const asking = useRef(false);
  const save = async () => {
    if (!ready || !shares || asking.current) return;
    const draft = { amount, categoryId, note: note.trim(), mode: pay.mode, accountId: pay.mode === 'cash' ? null : pay.accountId, shares, ...when };
    let ruleId = rule?.id ?? null;
    const match = choice === undefined ? suggest(draft, data) : null;
    if (match) {
      asking.current = true;
      const answer = await askAbout(match, when.date, today, data);
      asking.current = false;
      if (answer === null) return;
      if (answer === 'yes') ruleId = match.rule.id;
    }
    void saveExpense(draft, entry ?? null, ruleId, newPeople.filter((p) => shares.some((x) => x.personId === p.id)));
    close();
  };
  const inside = useTypedKeys(press, () => void save());
  const names = split.people.map((p) => [...data.people, ...newPeople].find((x) => x.id === p.id)?.name ?? '');
  const splitText = !names.length ? 'Split' : shares === null || !amount ? `Split with ${names.length === 1 ? names[0] : names.length}` : `${names.length === 1 ? `${names[0]} owes` : `${names.length} friends owe`} ${formatINR(shares.reduce((n, x) => n + x.amount, 0))}`;

  return (
    <div ref={inside} className="flex min-h-0 flex-1 flex-col justify-between gap-1 overflow-y-auto short:gap-0.5 overscroll-contain px-4 pb-[max(12px,calc(env(safe-area-inset-bottom)-6px))]">
      <div className="flex min-h-[68px] flex-1 short:min-h-[44px] items-center justify-center"><AmountDisplay raw={raw} untouched={untouched} /></div>
      <div className="-my-[5px] flex max-w-full items-center justify-center gap-2">
        <Tag Icon={IoPeopleOutline} on={split.people.length > 0} onClick={() => setSplitting(true)}>{splitText}</Tag>
        {canLink && <Tag Icon={IoRepeat} on={!!rule} onClick={() => setChoosing(true)}>{rule ? <>{rule.name}<span className="font-normal opacity-80">, {target ? targetText(target, today) : 'paid with this'}</span></> : 'Link to a recurring payment'}</Tag>}
      </div>
      <div className="flex items-center gap-2">
        <input type="text" value={note} onChange={(e: any) => setNote(e.target.value)} placeholder="Add a note" aria-label="Note" maxLength={80} enterKeyHint="done" autoComplete="off"
          onKeyDown={(e: any) => { if (e.key === 'Enter') e.target.blur(); }}
          className="h-11 min-w-0 flex-1 rounded-full bg-fill px-4 text-body outline-none focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-tint" />
        <WhenPill date={when.date} time={when.time} onChange={(date, time) => setWhen({ date, time })} />
      </div>
      <div className="mt-2"><CategoryPicker value={categoryId} onChange={setCategoryId} /></div>
      <div className="mt-2"><PaymentPicker mode={pay.mode} accountId={pay.accountId} onChange={choosePay} /></div>
      <AmountPad press={press} clear={clear} className="max-h-[270px] min-h-[188px] flex-[3]" />
      <div className="pt-1.5">
        <BigButton disabled={!ready} onClick={() => void save()}>{amount === 0 ? 'Enter an amount' : !categoryId ? 'Choose a category' : shares === null ? 'Check the split' : `Save ${formatINR(amount)}`}</BigButton>
      </div>
      {splitting && <SplitSheet amount={amount} split={split} added={newPeople} onChange={(s, p) => { setSplit(s); setNewPeople(p); }} onClose={() => setSplitting(false)} />}
      {choosing && <LinkSheet value={rule?.id ?? null} date={when.date} except={entry?.id} onChange={setChoice} onClose={() => setChoosing(false)} />}
    </div>
  );
}

const Tag = ({ Icon, on, onClick, children }: { Icon: (p: any) => any; on: boolean; onClick: () => void; children: any }) => (
  <button type="button" onClick={onClick} className="flex min-h-11 min-w-0 items-center active:opacity-60">
    <span className={`flex h-[34px] min-w-0 items-center gap-1.5 rounded-full px-3.5 text-sub ${on ? 'bg-pill font-medium' : 'bg-fill text-second'}`}>
      <Icon className="shrink-0 text-[17px]" aria-hidden /><span className="truncate">{children}</span>
    </span>
  </button>
);

/** Shows the recurring expense's details, and asks whether this is its payment. */
function askAbout({ rule, target }: Match, paidOn: ISODate, today: ISODate, data: Data): Promise<string | null> {
  const { state } = statusOf(rule, data.entries, today);
  const after = target.replaces && rule.repeat.unit !== 'days' ? rule : payBill(rule, paidOn, target.due);
  return askChoice({
    title: `Is this for ${rule.name}?`,
    message: (
      <>
        <span className="mb-2.5 flex items-center justify-between gap-3 rounded-[18px] bg-fill px-3.5 py-2.5 text-label">
          <span><span className="block font-semibold">{formatINR(rule.amount)}</span><span className="block text-second">{repeatLabel(rule.repeat)}</span></span>
          <span className="text-right"><StateLabel state={target.replaces ? 'paid' : state === 'paid' ? 'due' : state} /><span className="block text-second">{target.replaces ? 'Added' : state === 'overdue' ? 'Since' : 'Due'} {nearDate(target.due, today)}</span></span>
        </span>
        {target.replaces
          ? `Kharchly already added this one. Yes replaces it with your expense, so it isn't counted twice.`
          : `Yes marks it as paid. The next one is due ${nearDate(nextOpen(after), today)}.`}
      </>
    ),
    choices: [{ value: 'yes', label: `Yes, it's for ${rule.name}`, look: 'main' }, { value: 'no', label: 'No, a separate expense' }, { value: 'back', label: 'Go Back' }],
  }).then((v) => (v === 'back' ? null : v));
}
