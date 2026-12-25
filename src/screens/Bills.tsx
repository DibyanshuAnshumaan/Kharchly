import { useState } from 'react';
import { IoCheckmark } from 'react-icons/io5';
import { countsFromPayment, nextOpen, skip, statusOf, targetOf, type Target } from '../lib/bills.ts';
import { nearDate, type ISODate } from '../lib/dates.ts';
import { useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { repeatLabel } from '../lib/recurring.ts';
import { skipOnce, useStore } from '../lib/store.ts';
import type { Recurring } from '../lib/types.ts';
import { Badge, BigButton, Group, Row, StateLabel } from '../ui/List.tsx';
import { GlassTextButton, Sheet, SheetBody, useCloseSheet } from '../ui/Sheet.tsx';
import { useUI } from '../ui/nav.ts';
import { RecurringSheet } from './Manage.tsx';

/** Opens the sheet for one recurring expense from any list. Put `view` somewhere on the page. */
export function useBill() {
  const { data } = useStore();
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Recurring | null>(null);
  const rule = data.recurring.find((r) => r.id === openId);
  return {
    show: (r: Recurring) => (r.paused ? setEditing(r) : setOpenId(r.id)),
    view: (
      <>
        {rule && <BillSheet rule={rule} onClose={() => setOpenId(null)} onEdit={() => setEditing(rule)} />}
        {editing && <RecurringSheet rule={editing} onClose={() => setEditing(null)} />}
      </>
    ),
  };
}

const EditButton = ({ onEdit }: { onEdit: () => void }) => { const close = useCloseSheet(); return <GlassTextButton onClick={() => { close(); onEdit(); }}>Edit</GlassTextButton>; };

function BillSheet({ rule, onClose, onEdit }: { rule: Recurring; onClose: () => void; onEdit: () => void }) {
  return <Sheet title={rule.name} onClose={onClose} trailing={<EditButton onEdit={onEdit} />}><SheetBody><BillActions rule={rule} /></SheetBody></Sheet>;
}
function BillActions({ rule }: { rule: Recurring }) {
  const close = useCloseSheet();
  const { add } = useUI();
  const { today, data } = useStore();
  const category = useCategories().find(rule.categoryId);
  const { state, due, paidOn } = statusOf(rule, data.entries, today);
  const then = nextOpen(skip(rule));
  return (
    <>
      <Group footer={`${rule.auto ? `Added by itself on ${nearDate(due, today)}, unless you log the payment first.` : 'Stays due until you log the payment or skip it.'}${countsFromPayment(rule) ? ' The next one counts from the day you pay.' : ''}`}>
        <Row icon={<Badge icon={category.icon} color={category.color} />} title={formatINR(rule.amount)} subtitle={repeatLabel(rule.repeat)} value={<><StateLabel state={state} />{state !== 'today' && <span className="block text-sub text-second">{state === 'paid' ? `on ${nearDate(paidOn!, today)}` : state === 'overdue' ? `since ${nearDate(due, today)}` : nearDate(due, today)}</span>}</>} />
        {state === 'paid' && <Row title="Next due" value={nearDate(due, today)} />}
      </Group>
      <BigButton onClick={() => { close(); add({ bill: rule }); }}>Log Payment</BigButton>
      <button type="button" onClick={() => { close(); void skipOnce(rule); }} className="mt-1 mb-2 min-h-12 w-full font-medium text-tint active:opacity-40">Skip to {nearDate(then, today)}</button>
    </>
  );
}

export const targetText = ({ due, replaces }: Target, today: ISODate): string =>
  replaces ? `replaces the one added on ${nearDate(due, today)}` : `${due < today ? 'was due' : 'due'} ${due === today ? 'today' : nearDate(due, today)}`;

/** Chooses which recurring expense a payment is for. */
export function LinkSheet({ value, date, except, onChange, onClose }: { value: string | null; date: ISODate; except: string | undefined; onChange: (id: string | null) => void; onClose: () => void }) {
  const { today, data } = useStore();
  const { find } = useCategories();
  const entries = data.entries.filter((e) => e.id !== except);
  const options = data.recurring.filter((r) => !r.paused || r.id === value).map((rule) => ({ rule, target: targetOf(rule, date, entries) })).sort((a, b) => (a.target.due < b.target.due ? -1 : 1));
  return (
    <Sheet title="Recurring Payment" onClose={onClose}>
      <SheetBody>
        <Options>
          {(pick) => (
            <Group footer="The recurring expense moves on to its next date, and isn't added a second time.">
              <Row title="Not a recurring payment" value={value === null ? <Tick /> : undefined} onClick={() => pick(() => onChange(null))} />
              {options.map(({ rule, target }) => {
                const c = find(rule.categoryId);
                const text = targetText(target, today);
                return <Row key={rule.id} icon={<Badge icon={c.icon} color={c.color} />} title={rule.name} subtitle={`${formatINR(rule.amount)}, ${text}`} value={rule.id === value ? <Tick /> : undefined} onClick={() => pick(() => onChange(rule.id))} />;
              })}
            </Group>
          )}
        </Options>
      </SheetBody>
    </Sheet>
  );
}
const Tick = () => <IoCheckmark className="text-[22px] text-tint" aria-label="Chosen" />;
function Options({ children }: { children: (pick: (run: () => void) => void) => any }) {
  const close = useCloseSheet();
  return children((run) => { run(); close(); });
}
