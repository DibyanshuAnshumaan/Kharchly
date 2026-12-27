import { memo, useState } from 'react';
import { IoAdd, IoCalendarOutline } from 'react-icons/io5';
import { clockTime, dayLabel, isClockTime, isISODate, timeText, type ISODate } from '../lib/dates.ts';
import { bgOf, useAccounts, useCategories } from '../lib/look.ts';
import { useStore } from '../lib/store.ts';
import { canPay, MODES, type Mode, type Place } from '../lib/types.ts';
import { AccountSheet, CategorySheet } from '../screens/Manage.tsx';
import { Segmented } from './List.tsx';
import { Glyph } from './icons.tsx';

export const CategoryPicker = memo(({ value, onChange }: { value: string; onChange: (id: string) => void }) => {
  const { active, find } = useCategories();
  const [adding, setAdding] = useState(false);
  const chosen = value ? find(value) : null;
  const shown = chosen?.archived && chosen.id ? [chosen, ...active] : active; // editing something in a removed category
  return (
    <div role="group" aria-label="Category" className="no-bar -mx-4 flex gap-0.5 overflow-x-auto px-3 roomy:flex-wrap roomy:justify-center">
      {shown.map((c) => {
        const on = c.id === value;
        return (
          <button key={c.id} type="button" aria-pressed={on} onClick={() => onChange(c.id)}
            className="flex w-[59px] shrink-0 flex-col items-center gap-1 rounded-[16px] py-1 active:opacity-60">
            <span className={`flex size-[46px] items-center justify-center rounded-full text-[21px] short:size-11 transition-colors duration-200 ${on ? `${bgOf[c.color]} text-oncolor` : 'bg-fill text-second'}`}><Glyph name={c.icon} /></span>
            <span className={`w-full truncate text-center text-[11.5px] leading-4 ${on ? 'font-semibold' : 'text-second'}`}>{c.name}</span>
          </button>
        );
      })}
      <button type="button" onClick={() => setAdding(true)} aria-label="New category" className="flex w-[59px] shrink-0 flex-col items-center gap-1 py-1 active:opacity-60">
        <span className="flex size-[46px] items-center justify-center rounded-full border border-dashed short:size-11 border-second/60 text-[22px] text-second"><IoAdd aria-hidden /></span>
        <span className="text-[11.5px] leading-4 text-second">New</span>
      </button>
      {adding && <CategorySheet onClose={() => setAdding(false)} onSaved={onChange} />}
    </div>
  );
});

export const PaymentPicker = memo(({ mode, accountId, onChange }: { mode: Mode; accountId: string | null; onChange: (mode: Mode, accountId: string | null) => void }) => {
  const { active, find } = useAccounts();
  const last = useStore().data.settings.lastAccount;
  const [adding, setAdding] = useState(false);
  const chosen = find(accountId);
  const fitting = (m: Mode) => active.filter((a) => canPay(m, a));
  // An old expense keeps showing its account, even one that was removed or has changed type since.
  const shown = chosen && !fitting(mode).includes(chosen) ? [chosen, ...fitting(mode)] : fitting(mode);
  const pick = (m: Mode) => {
    if (m === 'cash') return onChange(m, null);
    const can = fitting(m); const has = (id: string | null) => can.find((a) => a.id === id)?.id;
    onChange(m, has(last[m]) ?? has(accountId) ?? can[0]?.id ?? null);
  };
  return (
    <div>
      <Segmented label="Payment mode" value={mode} options={MODES} onChange={pick} />
      <div role="group" aria-label="Account" aria-hidden={mode === 'cash'} className={`no-bar -mx-4 mt-1 flex gap-2 overflow-x-auto px-4 transition-opacity duration-200 ${mode === 'cash' ? 'invisible opacity-0' : ''}`}>
        {shown.map((a) => {
          const on = a.id === accountId;
          return (
            <button key={a.id} type="button" aria-pressed={on} onClick={() => onChange(mode, a.id)} className="flex min-h-11 shrink-0 items-center active:opacity-60">
              <span className={`flex h-[34px] max-w-44 items-center rounded-full px-3.5 text-sub transition-colors duration-200 ${on ? 'lens font-semibold' : 'text-second'}`}><span className="truncate">{a.name}</span></span>
            </button>
          );
        })}
        {shown.length > 0 && <button type="button" aria-pressed={accountId === null} onClick={() => onChange(mode, null)} className="flex min-h-11 shrink-0 items-center active:opacity-60"><span className={`flex h-[34px] items-center rounded-full px-3.5 text-sub transition-colors duration-200 ${accountId === null ? 'lens font-semibold' : 'text-second'}`}>None</span></button>}
        {!shown.length && (
          <button type="button" onClick={() => setAdding(true)} className="flex min-h-11 shrink-0 items-center gap-1 text-sub font-medium text-tint active:opacity-40"><IoAdd className="text-[18px]" aria-hidden />{mode === 'credit' ? 'Add a credit card' : 'Add a bank account'}</button>
        )}
      </div>
      {adding && <AccountSheet kind={mode === 'credit' ? 'credit' : 'savings'} onClose={() => setAdding(false)} onSaved={(id) => onChange(mode, id)} />}
    </div>
  );
});

/** Opens the phone's own date picker. */
export function DatePill({ value, max, onChange, label = 'Date', format }: { value: ISODate; max?: ISODate; onChange: (d: ISODate) => void; label?: string; format?: (d: ISODate) => string }) {
  const { today } = useStore();
  return (
    <span className="relative flex min-h-11 shrink-0 items-center overflow-hidden rounded-full has-focus-visible:outline-3 has-focus-visible:outline-tint">
      <span className="bg-fill flex h-[34px] items-center gap-1.5 rounded-full px-3.5 text-sub font-medium"><IoCalendarOutline className="text-[16px]" aria-hidden />{(format ?? ((d) => dayLabel(d, today)))(value)}</span>
      <input type="date" aria-label={label} value={value} max={max} required
        onClick={(e: any) => { if (matchMedia('(pointer: fine)').matches) try { e.currentTarget.showPicker?.(); } catch { /* not allowed here: type the date instead */ } }}
        onChange={(e: any) => { const v = e.target.value; if (isISODate(v)) onChange(max && v > max ? max : v); }}
        className="clear-date absolute inset-0 text-[17px] opacity-0" />
    </span>
  );
}

/** Date and time together, in the phone's own picker. Nothing later than now. */
export function WhenPill({ date, time, small, onChange }: { date: ISODate; time: string | null; /** As tall as the other small pills beside it. */ small?: boolean; onChange: (date: ISODate, time: string) => void }) {
  const { today } = useStore();
  return (
    <span className="relative flex min-h-11 shrink-0 items-center overflow-hidden rounded-full has-focus-visible:outline-3 has-focus-visible:outline-tint">
      <span className={`flex items-center rounded-full bg-fill text-sub ${small ? 'h-[34px] px-3.5' : 'h-11 px-4'}`}>{dayLabel(date, today)}{time && <span className="ml-1.5 text-second tabular-nums">{timeText(time)}</span>}</span>
      <input type="datetime-local" aria-label="Date and time" value={`${date}T${time ?? '12:00'}`} max={`${today}T23:59`} required
        onClick={(e: any) => { if (matchMedia('(pointer: fine)').matches) try { e.currentTarget.showPicker?.(); } catch { /* not allowed here: type it instead */ } }}
        onChange={(e: any) => {
          const [d = '', t = ''] = String(e.target.value).split('T');
          const clock = t.slice(0, 5);
          if (isISODate(d) && isClockTime(clock)) onChange(d > today ? today : d, d > today ? clockTime() : clock);
        }}
        className="clear-date absolute inset-0 text-[17px] opacity-0" />
    </span>
  );
}

/** One line of accounts, plus cash. */
export function PlacePicker({ label, value, places, onChange }: { label: string; value: Place; places: { id: Place; name: string }[]; onChange: (p: Place) => void }) {
  return (
    <div role="group" aria-label={label} className="-mr-4 flex items-center">
      <span className="w-[52px] shrink-0 pl-1 text-sub text-second">{label}</span>
      <div className="no-bar flex min-w-0 flex-1 gap-2 overflow-x-auto pr-4">
        {places.map((p) => {
          const on = p.id === value;
          return (
            <button key={p.id} type="button" aria-pressed={on} onClick={() => onChange(p.id)} className="flex min-h-11 shrink-0 items-center active:opacity-60">
              <span className={`flex h-[34px] max-w-44 items-center rounded-full px-3.5 text-sub transition-colors duration-200 ${on ? 'lens font-semibold' : 'text-second'}`}><span className="truncate">{p.name}</span></span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
