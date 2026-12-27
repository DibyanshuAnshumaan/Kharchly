import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { IoAlertCircle, IoCheckmarkCircle, IoChevronForward, IoPauseCircle, IoTime, IoTimeOutline } from 'react-icons/io5';
import type { BillState } from '../lib/bills.ts';
import { atOf } from '../lib/look.ts';
import { cleanTyped, groupIndian } from '../lib/money.ts';
import type { Color } from '../lib/types.ts';
import { Glyph } from './icons.tsx';

export function Group({ title, action, footer, children, className = '' }: { title?: string; action?: ReactNode; footer?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`mb-8 ${className}`}>
      {title && <div className="flex min-h-9 items-center justify-between pr-1 pl-4"><h2 className="text-sub text-second">{title}</h2>{action}</div>}
      <div className="card overflow-hidden rounded-[26px]">{children}</div>
      {footer && <p className="px-4 pt-2 text-foot text-second">{footer}</p>}
    </section>
  );
}

/** Hairline between rows that starts at the text, not at the icon. */
const rowCore = 'relative flex w-full min-h-[52px] items-center gap-3 px-4 py-2 text-left not-last:after:absolute not-last:after:right-4 not-last:after:bottom-0 not-last:after:h-px not-last:after:origin-bottom not-last:after:scale-y-50 not-last:after:bg-line';
const rowBase = `${rowCore} not-last:after:left-4`;
const rowIcon = `${rowCore} not-last:after:left-[66px]`;
const rowSlim = `${rowCore} not-last:after:left-[52px]`;
const rowDot = `${rowCore} not-last:after:left-[46px]`;

const SIZE = { sm: 'size-9 text-[18px]', md: 'size-[38px] text-[19px]', lg: 'size-12 text-[24px]' };
/** An icon on a round well of its own colour. */
export const Well = ({ at, size = 'md', children }: { at?: string; size?: keyof typeof SIZE; children: ReactNode }) => (
  <span aria-hidden className={`well flex shrink-0 items-center justify-center rounded-full ${at ?? '[--at:var(--tint)]'} ${SIZE[size]}`}>{children}</span>
);
export const Badge = ({ icon, color, size = 'md' }: { icon: string; color: Color; size?: keyof typeof SIZE }) => <Well at={atOf[color]} size={size}><Glyph name={icon} /></Well>;

export function Row({ icon, slim, dot, title, subtitle, value, onClick, chevron, children, danger, tint, label, muted, pressed }: {
  icon?: ReactNode; /** A bare outline icon, without a well. */ slim?: ReactNode; /** The icon is only a coloured dot. */ dot?: boolean; title: ReactNode; subtitle?: ReactNode; value?: ReactNode; onClick?: (() => void) | undefined; chevron?: boolean; children?: ReactNode; danger?: boolean; tint?: boolean; label?: string; muted?: boolean; /** For a row that switches something on and off. */ pressed?: boolean;
}) {
  const body = (
    <>
      {icon}{slim && <span aria-hidden className="flex w-6 shrink-0 justify-center text-[22px] text-second">{slim}</span>}
      <span className={`min-w-0 flex-1 ${muted ? 'opacity-55' : ''}`}>
        <span className={`block wrap-anywhere ${danger ? 'text-danger' : tint ? 'font-medium text-tint' : ''}`}>{title}</span>
        {subtitle && <span className="block wrap-anywhere text-sub text-second">{subtitle}</span>}
        {children}
      </span>
      {value !== undefined && <span className={`shrink-0 text-right ${muted ? 'opacity-55' : ''}`}>{value}</span>}
      {chevron && <IoChevronForward className="-mr-1 shrink-0 text-[16px] text-second opacity-60" aria-hidden />}
    </>
  );
  const cls = dot ? rowDot : icon ? rowIcon : slim ? rowSlim : rowBase;
  return onClick
    ? <button type="button" onClick={onClick} aria-label={label} aria-pressed={pressed} className={`${cls} transition-colors hover:bg-press active:bg-press active:delay-75`}>{body}</button>
    : <div className={cls}>{body}</div>;
}

/** A friend's first letter. */
export const Avatar = ({ name }: { name: string }) => <Well><span className="text-body font-semibold">{[...name.trim()][0]?.toUpperCase() ?? '?'}</span></Well>;

const STATE = {
  overdue: { label: 'Overdue', cls: 'text-danger', Icon: IoAlertCircle }, today: { label: 'Due today', cls: 'text-warn', Icon: IoTime },
  due: { label: 'Due', cls: 'text-second', Icon: IoTimeOutline }, paid: { label: 'Paid', cls: 'text-good', Icon: IoCheckmarkCircle }, paused: { label: 'Paused', cls: 'text-second', Icon: IoPauseCircle },
};
/** Paid, due or overdue, always with its word and not only a colour. */
export function StateLabel({ state }: { state: BillState }) {
  const { label, cls, Icon } = STATE[state];
  return <span className={`inline-flex items-center gap-1 text-sub font-semibold whitespace-nowrap ${cls}`}><Icon className="shrink-0 text-[16px]" aria-hidden />{label}</span>;
}

/** How much of something is used up. `tone` says whether that's fine, close to the end, or past it. */
export const Meter = ({ percent, tone = 'fine', label }: { percent: number; tone?: 'fine' | 'near' | 'over'; label: string }) => (
  <span role="img" aria-label={label} className="tube block h-1.5 rounded-full"><span className="block h-full overflow-hidden rounded-full">
    <span className={`liquid block h-full rounded-full ${tone === 'over' ? 'bg-danger' : tone === 'near' ? 'bg-amber' : 'bg-pri'}`} style={{ width: `${Math.min(100, percent)}%`, minWidth: percent > 0 ? 6 : 0 }} />
  </span></span>
);

export function TextField({ label, value, onChange, placeholder, maxLength = 40, onEnter }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; maxLength?: number; onEnter?: () => void }) {
  return (
    <label className={rowBase}>
      <span className="shrink-0">{label}</span>
      <input type="text" value={value} placeholder={placeholder} maxLength={maxLength} autoComplete="off" autoCapitalize="sentences" enterKeyHint="done"
        onChange={(e: any) => onChange(e.target.value)} onKeyDown={(e: any) => { if (e.key === 'Enter') { e.target.blur(); onEnter?.(); } }}
        className="min-h-11 min-w-0 flex-1 bg-transparent text-right outline-none" />
    </label>
  );
}

/** Rupee amount field. Adds the Indian commas while typing and keeps the cursor where it was. */
export function MoneyField({ label, value, onChange, placeholder = '0' }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const [whole = '', frac] = value.split('.');
  const shown = value === '' ? '' : groupIndian(whole) + (frac === undefined ? '' : `.${frac}`);
  useLayoutEffect(() => {
    if (caret.current === null || !ref.current) return;
    let pos = 0;
    for (let seen = 0; pos < shown.length && seen < caret.current; pos++) if (shown[pos] !== ',') seen++;
    ref.current.setSelectionRange(pos, pos);
    caret.current = null;
  }, [shown]);
  return (
    <label className={rowBase}>
      <span className="shrink-0">{label}</span>
      <span className="flex min-w-0 flex-1 items-center justify-end">
        <span className={value ? '' : 'text-second'}>₹</span>
        <input ref={ref} type="text" inputMode="decimal" value={shown} placeholder={placeholder} autoComplete="off" enterKeyHint="done"
          style={{ width: `calc(${Math.max(shown.length || placeholder.length, 1)}ch + 4px)` }}
          onKeyDown={(e: any) => { if (e.key === 'Enter') e.target.blur(); }}
          onChange={(e: any) => {
            const before = e.target.value.slice(0, e.target.selectionStart ?? 0);
            caret.current = before.replace(/[^\d.]/g, '').length;
            onChange(cleanTyped(e.target.value));
          }}
          className="min-h-11 max-w-full bg-transparent text-right tabular-nums outline-none" />
      </span>
    </label>
  );
}

export function SelectField({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <label className={rowBase}>
      <span className="shrink-0">{label}</span>
      <span className="relative flex min-h-11 min-w-0 flex-1 items-center justify-end">
        <span className="truncate font-medium text-tint">{options.find((o) => o.value === value)?.label}</span>
        <select value={value} onChange={(e: any) => onChange(e.target.value)} aria-label={label} className="absolute inset-0 w-full appearance-none text-[17px] opacity-0">
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </span>
    </label>
  );
}

export function Switch({ label, detail, checked, onChange, flush, slim }: { slim?: ReactNode; label: string; detail?: string; checked: boolean; onChange: (v: boolean) => void; /** Beside a handle, which already has its space and line. */ flush?: boolean }) {
  const id = useId();
  return (
    <label className={flush ? 'flex min-h-[56px] w-full items-center gap-3 py-2 pr-4' : slim ? rowSlim : rowBase}>
      {slim && <span aria-hidden className="flex w-6 shrink-0 justify-center text-[22px] text-second">{slim}</span>}
      <span className="min-w-0 flex-1">{label}{detail && <span id={id} className="block text-sub text-second">{detail}</span>}</span>
      <input type="checkbox" role="switch" checked={checked} aria-describedby={detail ? id : undefined} onChange={(e: any) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className="relative h-7 w-16 shrink-0 rounded-full bg-fill2 transition-colors duration-300 peer-checked:bg-pri peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-tint after:absolute after:top-0.5 after:left-0.5 after:h-6 after:w-[38px] after:rounded-full after:bg-white after:shadow-[0_2px_6px_rgb(0_0_0/0.2)] after:transition-transform after:duration-300 after:ease-spring peer-checked:after:translate-x-[22px]" />
    </label>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string; short?: string }[]; onChange: (v: T) => void }) {
  const name = useId();
  const index = Math.max(0, options.findIndex((o) => o.id === value));
  return (
    <fieldset className="tube relative flex h-11 min-w-0 rounded-full [--lens:var(--thumb)]">
      <legend className="sr-only">{label}</legend>
      <span aria-hidden className="absolute top-[3px] bottom-[3px] left-[3px] lens rounded-full transition-transform duration-[300ms] ease-spring"
        style={{ width: `calc((100% - 6px) / ${options.length})`, transform: `translateX(${index * 100}%)` }} />
      {options.map((o) => (
        <label key={o.id} className={`relative flex flex-1 items-center justify-center rounded-full ${options.length > 4 ? 'text-[13.5px]' : options.length > 3 ? 'text-[min(0.84rem,15px)]' : 'text-[min(0.882rem,17px)]'} font-medium text-second transition-colors has-checked:font-semibold has-checked:text-label has-focus-visible:outline-3 has-focus-visible:outline-tint`}>
          <input type="radio" name={name} aria-label={o.label} checked={o.id === value} onChange={() => onChange(o.id)} className="absolute inset-0 opacity-0" />
          {o.short ?? o.label}
        </label>
      ))}
    </fieldset>
  );
}

export const BigButton = ({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) => (
  <button type="button" onClick={onClick} disabled={disabled}
    className={`relative flex min-h-[54px] w-full items-center justify-center rounded-full px-5 short:min-h-[50px] font-semibold active:opacity-70 ${disabled ? 'bg-fill text-second' : 'glass-tint text-onpri'}`}>{children}</button>
);

export const AddMore = ({ onClick }: { onClick: () => void }) => <button type="button" onClick={onClick} className="mb-5 min-h-11 w-full font-medium text-tint active:opacity-40">Show More</button>;

export function Empty({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-8 py-12 text-center">
      <Glyph name={icon} className="mb-3 text-[34px] text-second" />
      <p className="text-section font-semibold">{title}</p>
      <div className="mt-1 text-sub text-second">{children}</div>
    </div>
  );
}
