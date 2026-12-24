import { useEffect, useRef, useState } from 'react';
import { IoBackspaceOutline } from 'react-icons/io5';
import { formatINR, formatTyped, paiseToTyped, pressKey, typedToPaise, type PadKey } from '../lib/money.ts';
import { addEntry, deleteEntry, saveEntry, useStore } from '../lib/store.ts';
import type { Entry } from '../lib/types.ts';
import { BigButton } from '../ui/List.tsx';
import { CategoryPicker, DatePill, PaymentPicker } from '../ui/Pickers.tsx';
import { Sheet, TextButton, useCloseSheet } from '../ui/Sheet.tsx';
import { toast } from '../ui/Toast.tsx';

const PAD: PadKey[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'];

export function ExpenseSheet({ entry, onClose }: { entry?: Entry | undefined; onClose: () => void }) {
  return (
    <Sheet tall title={entry ? 'Edit Expense' : 'New Expense'} onClose={onClose} trailing={entry ? <DeleteButton entry={entry} /> : undefined}>
      <ExpenseForm entry={entry} />
    </Sheet>
  );
}
function DeleteButton({ entry }: { entry: Entry }) {
  const close = useCloseSheet();
  return <TextButton danger onClick={() => { close(); void deleteEntry(entry); }}>Delete</TextButton>;
}

function ExpenseForm({ entry }: { entry?: Entry | undefined }) {
  const close = useCloseSheet();
  const { today, data: { settings, accounts } } = useStore();
  const live = (id: string | null) => (accounts.some((a) => a.id === id && !a.archived) ? id : null);
  const firstAccount = [...accounts].filter((a) => !a.archived).sort((a, b) => a.order - b.order)[0]?.id ?? null;
  const [raw, setRaw] = useState(entry ? paiseToTyped(entry.amount) : '');
  const [untouched, setUntouched] = useState(!!entry); // the first digit replaces the old amount
  const [categoryId, setCategoryId] = useState(entry?.categoryId ?? '');
  const [note, setNote] = useState(entry?.note ?? '');
  const [date, setDate] = useState(entry?.date ?? today);
  const [mode, setMode] = useState(entry?.mode ?? settings.lastMode);
  const [accountId, setAccountId] = useState(entry ? entry.accountId : settings.lastMode === 'cash' ? null : live(settings.lastAccount[settings.lastMode]) ?? firstAccount);
  const [saving, setSaving] = useState(false);
  const amount = typedToPaise(raw);
  const ready = amount > 0 && categoryId !== '';

  const press = (key: PadKey) => {
    setRaw((r) => pressKey(untouched && key !== 'back' ? '' : r, key));
    setUntouched(false);
  };
  const save = async () => {
    if (!ready || saving) return;
    setSaving(true);
    const draft = { amount, categoryId, note: note.trim(), mode, accountId: mode === 'cash' ? null : accountId, date };
    const ok = entry ? await saveEntry({ ...entry, ...draft }) : await addEntry(draft);
    setSaving(false);
    if (!ok) return;
    if (!entry) toast(`Added ${formatINR(amount)}`);
    close();
  };

  // A real keyboard works too.
  const latest = useRef({ press, save }); latest.current = { press, save };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || el.closest('input, dialog dialog')) return;
      if (/^[0-9.]$/.test(e.key)) latest.current.press(e.key as PadKey);
      else if (e.key === 'Backspace') latest.current.press('back');
      else if (e.key === 'Enter' && el.tagName !== 'BUTTON') void latest.current.save();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const shown = formatTyped(raw);
  const size = shown.length > 10 ? 'text-[38px]' : shown.length > 7 ? 'text-[48px]' : 'text-[60px]';
  return (
    <div className="flex min-h-0 flex-1 flex-col justify-between gap-1 overflow-y-auto overscroll-contain px-4 pb-[max(12px,calc(env(safe-area-inset-bottom)-6px))]">
      <div className="flex min-h-[68px] flex-1 items-center justify-center">
        <output aria-label="Amount" aria-live="polite" className={`${size} rounded-[18px] px-3 leading-none font-semibold tracking-tight transition-[font-size,color] duration-150 ${raw ? '' : 'text-second/60'} ${untouched ? 'bg-fill' : ''}`}>
          <span className="mr-0.5 align-[0.14em] text-[0.62em] font-medium">₹</span>{shown}
        </output>
      </div>
      <div className="flex items-center gap-2">
        <input type="text" value={note} onChange={(e: any) => setNote(e.target.value)} placeholder="Add a note" aria-label="Note" maxLength={80} enterKeyHint="done" autoComplete="off"
          onKeyDown={(e: any) => { if (e.key === 'Enter') e.target.blur(); }}
          className="h-11 min-w-0 flex-1 rounded-full bg-fill px-4 text-body outline-none focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-tint" />
        <DatePill value={date} max={today} onChange={setDate} />
      </div>
      <div className="mt-2"><CategoryPicker value={categoryId} onChange={setCategoryId} /></div>
      <div className="mt-2"><PaymentPicker mode={mode} accountId={accountId} onChange={(m, a) => { setMode(m); setAccountId(a); }} /></div>
      <div className="grid min-h-[188px] max-h-[270px] flex-[3] touch-manipulation grid-cols-3 grid-rows-4 gap-1.5">
        {PAD.map((k) => <PadButton key={k} k={k} press={press} clear={() => { setRaw(''); setUntouched(false); }} />)}
      </div>
      <div className="pt-1.5">
        <BigButton disabled={!ready || saving} onClick={() => void save()}>{amount === 0 ? 'Enter an amount' : !categoryId ? 'Choose a category' : `Save ${formatINR(amount)}`}</BigButton>
      </div>
    </div>
  );
}

/** Reacts as the finger lands, so fast typing with two thumbs never drops a digit. */
function PadButton({ k, press, clear }: { k: PadKey; press: (k: PadKey) => void; clear: () => void }) {
  const hold = useRef(0);
  const stop = () => clearTimeout(hold.current);
  return (
    <button type="button" aria-label={k === 'back' ? 'Delete digit' : k === '.' ? 'Decimal point' : k}
      onPointerDown={(e: any) => { if (e.button !== 0) return; press(k); if (k === 'back') hold.current = window.setTimeout(clear, 500); }}
      onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop}
      onClick={(e: any) => { if (e.detail === 0) press(k); }}
      className="flex min-h-11 touch-manipulation items-center justify-center rounded-[18px] bg-cell text-[26px] font-medium transition-colors duration-200 active:bg-fill2 active:duration-0">
      {k === 'back' ? <IoBackspaceOutline aria-hidden /> : k}
    </button>
  );
}
