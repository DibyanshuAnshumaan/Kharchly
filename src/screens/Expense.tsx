import { useCallback, useMemo, useState } from 'react';
import { IoRepeat, IoTrashOutline } from 'react-icons/io5';
import { suggest, targetOf } from '../lib/bills.ts';
import { clockTime } from '../lib/dates.ts';
import { formatINR } from '../lib/money.ts';
import { deleteEntry, saveExpense, useStore } from '../lib/store.ts';
import type { Entry, Mode, Recurring } from '../lib/types.ts';
import { AmountDisplay, AmountPad, useAmount, useTypedKeys } from '../ui/AmountPad.tsx';
import { BigButton } from '../ui/List.tsx';
import { CategoryPicker, PaymentPicker, WhenPill } from '../ui/Pickers.tsx';
import { RoundButton, Sheet, useCloseSheet } from '../ui/Sheet.tsx';
import { LinkSheet, targetText } from './Bills.tsx';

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
  const live = (id: string | null) => (accounts.some((a) => a.id === id && !a.archived) ? id : null);
  const firstAccount = [...accounts].filter((a) => !a.archived).sort((a, b) => a.order - b.order)[0]?.id ?? null;
  const { raw, untouched, press, clear, amount } = useAmount(from?.amount ?? 0);
  const [categoryId, setCategoryId] = useState(from?.categoryId ?? '');
  const [note, setNote] = useState(entry?.note ?? bill?.name ?? '');
  const [when, setWhen] = useState(() => (entry ? { date: entry.date, time: entry.time } : { date: today, time: clockTime() as string | null }));
  const [pay, setPay] = useState(() => (from ? { mode: from.mode, accountId: from.accountId }
    : { mode: settings.lastMode, accountId: settings.lastMode === 'cash' ? null : live(settings.lastAccount[settings.lastMode]) ?? firstAccount }));
  const choosePay = useCallback((mode: Mode, accountId: string | null) => setPay({ mode, accountId }), []);
  const ready = amount > 0 && categoryId !== '';

  // The recurring expense this pays. Until the person chooses, a new expense that looks like one is linked to it.
  const [choice, setChoice] = useState<string | null | undefined>(bill ? bill.id : entry ? entry.link?.ruleId ?? null : undefined);
  const [choosing, setChoosing] = useState(false);
  const guess = useMemo(() => (choice === undefined ? suggest({ amount, categoryId, note, date: when.date }, data) : null), [choice, amount, categoryId, note, when.date, data]);
  const rule = choice === undefined ? guess?.rule : data.recurring.find((r) => r.id === choice);
  const kept = entry?.link && entry.link.ruleId === rule?.id;
  const target = rule && !kept ? guess?.target ?? targetOf(rule, when.date, data.entries.filter((e) => e.id !== entry?.id)) : null;
  const automatic = !!entry?.recurringId && !entry.link; // added by the app for its bill already
  const canLink = rule || (choice === null && !automatic && data.recurring.some((r) => !r.paused));

  const save = () => {
    if (!ready) return;
    const draft = { amount, categoryId, note: note.trim(), mode: pay.mode, accountId: pay.mode === 'cash' ? null : pay.accountId, ...when };
    void saveExpense(draft, entry ?? null, rule?.id ?? null);
    close();
  };
  const inside = useTypedKeys(press, save);

  return (
    <div ref={inside} className="flex min-h-0 flex-1 flex-col justify-between gap-1 overflow-y-auto short:gap-0.5 overscroll-contain px-4 pb-[max(12px,calc(env(safe-area-inset-bottom)-6px))]">
      <div className="flex min-h-[68px] flex-1 short:min-h-[44px] items-center justify-center"><AmountDisplay raw={raw} untouched={untouched} /></div>
      {canLink && (
        <button type="button" onClick={() => setChoosing(true)} className="-my-[5px] flex min-h-11 max-w-full items-center self-center active:opacity-60">
          <span className={`flex h-[34px] min-w-0 items-center gap-1.5 rounded-full px-3.5 text-sub ${rule ? 'bg-pill font-medium' : 'bg-fill text-second'}`}>
            <IoRepeat className="shrink-0 text-[17px]" aria-hidden />
            <span className="truncate">{rule ? <>{rule.name}<span className="font-normal opacity-80">, {target ? targetText(target, today) : 'paid with this'}</span></> : 'Link to a recurring payment'}</span>
          </span>
        </button>
      )}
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
        <BigButton disabled={!ready} onClick={save}>{amount === 0 ? 'Enter an amount' : !categoryId ? 'Choose a category' : `Save ${formatINR(amount)}`}</BigButton>
      </div>
      {choosing && <LinkSheet value={rule?.id ?? null} date={when.date} except={entry?.id} onChange={setChoice} onClose={() => setChoosing(false)} />}
    </div>
  );
}
