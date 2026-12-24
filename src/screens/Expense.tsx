import { useCallback, useState } from 'react';
import { IoTrashOutline } from 'react-icons/io5';
import { clockTime } from '../lib/dates.ts';
import { formatINR } from '../lib/money.ts';
import { addEntry, deleteEntry, saveEntry, useStore } from '../lib/store.ts';
import type { Entry, Mode } from '../lib/types.ts';
import { AmountDisplay, AmountPad, useAmount, useTypedKeys } from '../ui/AmountPad.tsx';
import { BigButton } from '../ui/List.tsx';
import { CategoryPicker, PaymentPicker, WhenPill } from '../ui/Pickers.tsx';
import { RoundButton, Sheet, useCloseSheet } from '../ui/Sheet.tsx';
import { toast } from '../ui/Toast.tsx';

export function ExpenseSheet({ entry, onClose }: { entry?: Entry | undefined; onClose: () => void }) {
  return (
    <Sheet tall title={entry ? 'Edit Expense' : 'New Expense'} onClose={onClose} trailing={entry ? <DeleteButton entry={entry} /> : undefined}>
      <ExpenseForm entry={entry} />
    </Sheet>
  );
}
function DeleteButton({ entry }: { entry: Entry }) {
  const close = useCloseSheet();
  return <RoundButton danger label="Delete" onClick={() => { close(); void deleteEntry(entry); }}><IoTrashOutline aria-hidden /></RoundButton>;
}

function ExpenseForm({ entry }: { entry?: Entry | undefined }) {
  const close = useCloseSheet();
  const { today, data: { settings, accounts } } = useStore();
  const live = (id: string | null) => (accounts.some((a) => a.id === id && !a.archived) ? id : null);
  const firstAccount = [...accounts].filter((a) => !a.archived).sort((a, b) => a.order - b.order)[0]?.id ?? null;
  const { raw, untouched, press, clear, amount } = useAmount(entry?.amount ?? 0);
  const [categoryId, setCategoryId] = useState(entry?.categoryId ?? '');
  const [note, setNote] = useState(entry?.note ?? '');
  const [when, setWhen] = useState(() => (entry ? { date: entry.date, time: entry.time } : { date: today, time: clockTime() as string | null }));
  const [pay, setPay] = useState(() => (entry ? { mode: entry.mode, accountId: entry.accountId }
    : { mode: settings.lastMode, accountId: settings.lastMode === 'cash' ? null : live(settings.lastAccount[settings.lastMode]) ?? firstAccount }));
  const choosePay = useCallback((mode: Mode, accountId: string | null) => setPay({ mode, accountId }), []);
  const ready = amount > 0 && categoryId !== '';

  const save = () => {
    if (!ready) return;
    const draft = { amount, categoryId, note: note.trim(), mode: pay.mode, accountId: pay.mode === 'cash' ? null : pay.accountId, ...when };
    if (entry) void saveEntry({ ...entry, ...draft });
    else { void addEntry(draft); toast(`Added ${formatINR(amount)}`); }
    close();
  };
  const inside = useTypedKeys(press, save);

  return (
    <div ref={inside} className="flex min-h-0 flex-1 flex-col justify-between gap-1 overflow-y-auto overscroll-contain px-4 pb-[max(12px,calc(env(safe-area-inset-bottom)-6px))]">
      <div className="flex min-h-[68px] flex-1 items-center justify-center"><AmountDisplay raw={raw} untouched={untouched} /></div>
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
    </div>
  );
}
