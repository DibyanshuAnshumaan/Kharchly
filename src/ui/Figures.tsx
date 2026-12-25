import type { ReactNode } from 'react';
import { formatINR, type Paise } from '../lib/money.ts';

/** The one big amount of a page, as large as fits. Its digits rise into place one after the other. */
export function BigAmount({ value, danger, size = 4 }: { value: Paise; danger?: boolean; /** Largest size, in rem. */ size?: number }) {
  const text = formatINR(value);
  const [before = '', after = ''] = text.split('₹');
  return (
    <div className="@container mt-0.5">
      <p key={text} className={`leading-[1.06] font-semibold tracking-[-0.045em] whitespace-nowrap tabular-nums ${danger ? 'text-danger' : ''}`} style={{ fontSize: `min(${size}rem, ${(100 / ((text.length - 0.4) * 0.6)).toFixed(1)}cqw)` }}>
        <span className="sr-only">{text}</span>
        <span aria-hidden>
          {before}<span className="mr-[0.06em] inline-block align-[0.42em] text-[0.5em] font-medium tracking-normal text-second">₹</span>
          {[...after].map((c, i) => <span key={i} className="inline-block animate-digit" style={{ animationDelay: `${i * 26}ms` }}>{c}</span>)}
        </span>
      </p>
    </div>
  );
}

export interface Part { amount: Paise; cls: string }
/** Amounts as coloured liquid in a glass tube. Whatever isn't filled is what's left. */
export function Tube({ parts, whole, label, thin }: { parts: Part[]; whole: Paise; label: string; thin?: boolean }) {
  const shown = parts.filter((p) => p.amount > 0);
  return (
    <span role="img" aria-label={label} className={`tube block rounded-full ${thin ? 'h-2 p-0' : 'h-3 p-0'}`}>
      <span className="block h-full overflow-hidden rounded-full"><span className="flex h-full animate-fillup gap-0.5">
        {shown.map((p, i) => <span key={i} className={`liquid min-w-2 rounded-full ${p.cls}`} style={{ width: `${Math.min(100, (p.amount / Math.max(1, whole)) * 100)}%` }} />)}
      </span></span>
    </span>
  );
}
/** A dot, what it stands for, and its amount. */
export const Key = ({ dot, label, children }: { dot: string; label: string; children: ReactNode }) => (
  <div>
    <dt className="flex items-center gap-1.5 text-foot text-second"><span className={`size-2 rounded-full ${dot}`} />{label}</dt>
    <dd className="font-semibold tabular-nums">{children}</dd>
  </div>
);
