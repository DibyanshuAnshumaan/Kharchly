import { useState } from 'react';
import { byCategory, total } from '../lib/budget.ts';
import { bgOf, useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import type { Entry } from '../lib/types.ts';
import { Glyph } from './icons.tsx';

/** One bar per category, longest first. Every bar carries its name, amount and share. */
export function CategoryChart({ entries, onPick }: { entries: Entry[]; onPick: (categoryId: string) => void }) {
  const { find } = useCategories();
  const [all, setAll] = useState(false);
  const rows = byCategory(entries);
  const sum = total(entries);
  const most = rows[0]?.amount ?? 1;
  const shown = all || rows.length <= 6 ? rows : rows.slice(0, 5);
  return (
    <>
      {shown.map(({ categoryId, amount }, i) => {
        const c = find(categoryId);
        const share = (amount / sum) * 100;
        const percent = share < 1 ? 'Under 1%' : `${Math.round(share)}%`;
        return (
          <button key={categoryId} type="button" onClick={() => onPick(categoryId)} aria-label={`${c.name}, ${formatINR(amount)}, ${percent} of spending. Show in History`}
            className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2 text-left transition-colors active:bg-press">
            <span className={`flex size-[38px] shrink-0 items-center justify-center rounded-full text-[19px] text-white ${bgOf[c.color]}`}><Glyph name={c.icon} /></span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-2"><span className="min-w-0 flex-1 truncate">{c.name}</span><span className="tabular-nums">{formatINR(amount)}</span></span>
              <span className="mt-1.5 flex items-center gap-3">
                <span className="min-w-0 flex-1"><span className={`grow block h-2 min-w-2 rounded-full ${bgOf[c.color]}`} style={{ width: `${(amount / most) * 100}%`, animationDelay: `${i * 45}ms` }} /></span>
                <span className="w-[4.6em] shrink-0 text-right text-foot text-second tabular-nums">{percent}</span>
              </span>
            </span>
          </button>
        );
      })}
      {shown.length < rows.length && <button type="button" onClick={() => setAll(true)} className="min-h-[52px] w-full px-4 text-left font-medium text-tint active:bg-press">Show all {rows.length} categories</button>}
    </>
  );
}
