import { useRef, useState, type ReactNode } from 'react';
import { IoReorderThree } from 'react-icons/io5';
import { moveRow } from '../lib/home.ts';
import { askChoice } from './Sheet.tsx';

/**
 * Rows that can be put in another order: drag the handle, tap it for Move Up and Move Down, or use the arrow keys.
 * While one is dragged the others make room, and the new order is given only when it's let go.
 */
export function Reorder<T extends { id: string }>({ rows, name, onChange, children }: { rows: T[]; name: (row: T) => string; onChange: (rows: T[]) => void; children: (row: T) => ReactNode }) {
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number; height: number } | null>(null);
  const start = useRef<{ y: number; from: number; tops: number[]; heights: number[]; moved: boolean } | null>(null);
  const moved = useRef(false);
  const shift = (from: number, by: number) => { const to = from + by; if (to >= 0 && to < rows.length) onChange(moveRow(rows, from, to)); };
  const menu = (i: number) => void askChoice({ title: `Move ${name(rows[i]!)}`, choices: [...(i > 0 ? [{ value: 'up', label: 'Move Up' }] : []), ...(i < rows.length - 1 ? [{ value: 'down', label: 'Move Down' }] : []), { value: 'no', label: 'Cancel' }] }).then((v) => { if (v === 'up') shift(i, -1); if (v === 'down') shift(i, 1); });
  const down = (e: any, from: number) => {
    if (e.button !== 0) return;
    moved.current = false;
    const items = [...e.currentTarget.closest('ul').children] as HTMLElement[]; // with large text the rows differ in height
    start.current = { y: e.clientY, from, tops: items.map((x) => x.offsetTop), heights: items.map((x) => x.offsetHeight), moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: any) => {
    const s = start.current; if (!s) return;
    const dy = e.clientY - s.y;
    if (!s.moved && Math.abs(dy) < 5) return;
    s.moved = moved.current = true;
    const { tops, heights, from } = s, last = rows.length - 1, height = heights[from]!;
    const offset = Math.min(tops[last]! + heights[last]! - tops[from]! - height, Math.max(tops[0]! - tops[from]!, dy));
    // It takes the place of every row whose middle its edge has passed.
    let to = from;
    while (to < last && tops[from]! + height + offset > tops[to + 1]! + heights[to + 1]! / 2) to++;
    while (to > 0 && to <= from && tops[from]! + offset < tops[to - 1]! + heights[to - 1]! / 2) to--;
    setDrag({ from, to, dy: offset, height });
  };
  const up = (e: any) => {
    const s = start.current; start.current = null;
    if (s?.moved && drag && e.type !== 'pointercancel' && drag.to !== s.from) onChange(moveRow(rows, s.from, drag.to));
    setDrag(null);
  };
  const place = (i: number) => {
    if (!drag) return undefined;
    if (i === drag.from) return { transform: `translateY(${drag.dy}px)`, zIndex: 2, position: 'relative' as const };
    const by = i > drag.from && i <= drag.to ? -1 : i < drag.from && i >= drag.to ? 1 : 0;
    return { transform: `translateY(${by * drag.height}px)`, transition: 'transform 180ms ease-out' };
  };
  return (
    <ul>
      {rows.map((row, i) => (
        <li key={row.id} style={place(i)} className={`flex items-center bg-cell not-last:border-b not-last:border-line ${drag?.from === i ? 'rounded-[18px] shadow-[0_6px_18px_var(--drop)]' : ''}`}>
          <button type="button" aria-label={`Move ${name(row)}. Place ${i + 1} of ${rows.length}`} onPointerDown={(e: any) => down(e, i)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            onClick={() => { if (!moved.current) menu(i); moved.current = false; }}
            onKeyDown={(e: any) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); shift(i, e.key === 'ArrowUp' ? -1 : 1); } }}
            className="flex size-13 shrink-0 cursor-grab touch-none items-center justify-center text-[24px] text-second active:cursor-grabbing"><IoReorderThree aria-hidden /></button>
          <div className="min-w-0 flex-1">{children(row)}</div>
        </li>
      ))}
    </ul>
  );
}
