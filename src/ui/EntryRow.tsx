import { useRef, useState } from 'react';
import { IoRepeat } from 'react-icons/io5';
import { bgOf, useAccounts, useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { deleteEntry } from '../lib/store.ts';
import { modeLabel, type Entry } from '../lib/types.ts';
import { useUI } from './nav.ts';
import { Glyph } from './icons.tsx';

const WIDTH = 88;
let closeOpen: (() => void) | null = null;

/** Tap to edit, swipe left to delete. */
export function EntryRow({ entry }: { entry: Entry }) {
  const { edit } = useUI();
  const category = useCategories().find(entry.categoryId);
  const account = useAccounts().find(entry.accountId);
  const [x, setX] = useState(0);
  const [live, setLive] = useState(false);
  const g = useRef<{ x: number; y: number; from: number; on: boolean } | null>(null);
  const swiped = useRef(false);
  const reset = () => setX(0);
  const details = [entry.note ? category.name : null, modeLabel(entry.mode), account?.name].filter(Boolean).join(' · ');
  const finish = (e: any) => {
    const s = g.current; g.current = null; setLive(false);
    if (!s?.on) return;
    const width = e.currentTarget.offsetWidth;
    if (e.type !== 'pointercancel' && x < -width * 0.6) { setX(-width); setTimeout(() => void deleteEntry(entry), 180); return; }
    if (x < -WIDTH / 2) { setX(-WIDTH); closeOpen = reset; } else setX(0);
  };
  return (
    <div className="group/row relative overflow-hidden">
      {x !== 0 && (
        <div className="absolute inset-y-0 right-0 flex justify-end bg-danger" style={{ width: Math.max(WIDTH, -x) }}>
          <button type="button" onClick={() => void deleteEntry(entry)} className="w-[88px] text-sub font-semibold text-white dark:text-black">Delete</button>
        </div>
      )}
      <button type="button"
        onPointerDown={(e: any) => { if (closeOpen && closeOpen !== reset && x === 0) { closeOpen(); closeOpen = null; } swiped.current = false; g.current = { x: e.clientX, y: e.clientY, from: x, on: false }; }}
        onPointerMove={(e: any) => {
          const s = g.current; if (!s) return;
          const dx = e.clientX - s.x;
          if (!s.on) {
            if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(e.clientY - s.y) * 1.3) return;
            s.on = true; swiped.current = true; s.x = e.clientX; setLive(true); e.currentTarget.setPointerCapture(e.pointerId); return;
          }
          setX(Math.min(0, s.from + dx));
        }}
        onPointerUp={finish} onPointerCancel={finish}
        onClick={() => { if (swiped.current) return; if (x !== 0) { setX(0); return; } edit(entry); }}
        style={{ transform: `translateX(${x}px)`, transition: live ? 'none' : 'transform 300ms cubic-bezier(0.32,0.72,0,1)' }}
        className="relative flex min-h-[60px] w-full touch-pan-y items-center gap-3 bg-cell px-4 py-2 text-left active:bg-[color-mix(in_srgb,var(--cell),var(--label)_7%)]">
        <span className={`flex size-[38px] shrink-0 items-center justify-center rounded-full text-[19px] text-white ${bgOf[category.color]}`}><Glyph name={category.icon} /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate">{entry.note || category.name}</span>
          <span className="flex items-center gap-1 text-sub text-second">{entry.recurringId && <IoRepeat className="shrink-0 text-[15px]" aria-label="Recurring" />}<span className="truncate">{details}</span></span>
        </span>
        <span className="shrink-0 text-right tabular-nums"><span className="block">{formatINR(entry.amount)}</span>{entry.time && <span className="block text-sub text-second">{entry.time}</span>}</span>
      </button>
      <span aria-hidden className="absolute right-4 bottom-0 left-[66px] h-px origin-bottom scale-y-50 bg-line group-last/row:hidden" />
    </div>
  );
}
