import { useRef, useState } from 'react';
import { shortDate, makeISO, monthLabel, monthName, parts, type MonthKey } from '../lib/dates.ts';
import { niceTop, shortINR, type Slice } from '../lib/insights.ts';
import { useCategories } from '../lib/look.ts';
import { formatINR, type Paise } from '../lib/money.ts';
import type { Color } from '../lib/types.ts';

/** Full class names, so Tailwind can find them. */
const strokeOf: Record<Color, string> = {
  blue: 'stroke-c-blue', orange: 'stroke-c-orange', aqua: 'stroke-c-aqua', yellow: 'stroke-c-yellow',
  magenta: 'stroke-c-magenta', green: 'stroke-c-green', violet: 'stroke-c-violet', red: 'stroke-c-red',
};

const R = 74, WIDTH = 9, GAP = 3;
const point = (turn: number) => { const a = turn * 2 * Math.PI - Math.PI / 2; return `${(80 + R * Math.cos(a)).toFixed(2)} ${(80 + R * Math.sin(a)).toFixed(2)}`; };

/** A thin ring of the month's categories. Tap a part to read it in the middle. The list under it says the same in words. */
export function Ring({ slices, total, label }: { slices: Slice[]; total: Paise; label: string }) {
  const { find } = useCategories();
  const [picked, setPicked] = useState<number | null>(null);
  const nameOf = (s: Slice) => (s.categoryId === null ? 'Others' : find(s.categoryId).name);
  const on = picked === null ? null : slices[picked] ?? null;
  const text = shortText(on ? on.amount : total);
  let from = 0;
  return (
    <div className="relative mx-auto mt-1 mb-7 w-[236px]">
      <svg viewBox="0 0 160 160" role="img" aria-label={`Spending by category: ${slices.map((s) => `${nameOf(s)} ${Math.round(s.share * 100)}%`).join(', ')}`} className="block w-full overflow-visible">
        {slices.map((s, i) => {
          const start = from; from += s.share;
          const cls = `${s.categoryId === null ? 'stroke-second' : strokeOf[find(s.categoryId).color]} transition-opacity duration-300 ${picked === null || picked === i ? '' : 'opacity-25'}`;
          const pad = Math.min(GAP / (2 * Math.PI * R), s.share * 0.3) / 2; // a sliver of the page shows between parts
          const a = start + pad, b = start + s.share - pad;
          const d = `M ${point(a)} A ${R} ${R} 0 ${b - a > 0.5 ? 1 : 0} 1 ${point(b)}`;
          const whole = s.share > 0.999;
          return (
            <g key={i} fill="none" className="cursor-pointer" onClick={() => setPicked(picked === i ? null : i)}>
              {whole ? <circle cx="80" cy="80" r={R} strokeWidth={WIDTH} className={cls} /> : <path d={d} strokeWidth={WIDTH} className={cls} />}
              {!whole && <path d={d} stroke="transparent" strokeWidth={WIDTH + 24} />}
            </g>
          );
        })}
      </svg>
      <div aria-live="polite" className="pointer-events-none absolute inset-0 m-auto flex size-[66%] flex-col items-center justify-center text-center">
        <span className="line-clamp-1 max-w-full text-sub text-second">{on ? nameOf(on) : label}</span>
        <span className={`font-semibold tracking-[-0.04em] tabular-nums ${text.length > 9 ? 'text-[1.6rem]' : 'text-[2.1rem]'}`}>{text}</span>
      </div>
    </div>
  );
}
const shortText = (p: Paise) => (p >= 1_000_000_00 ? shortINR(p) : formatINR(Math.round(p / 100) * 100));

const tick = (value: Paise, top: Paise) => (top >= 10_000_00 ? shortINR(value) : formatINR(value));
/** One bar per day. Touch or drag along it to read a day. `through` is the last day that has happened. */
export function DayBars({ days, month, through }: { days: Paise[]; month: MonthKey; through: number }) {
  const [picked, setPicked] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const top = niceTop(Math.max(...days));
  const sum = days.reduce((n, d) => n + d, 0);
  const { y, m } = parts(`${month}-01`);
  const label = (i: number) => shortDate(makeISO(y, m, i + 1), `${month}-01`);
  const at = (e: any) => { const box = plot.current!.getBoundingClientRect(); return Math.min(through, Math.max(1, Math.ceil(((e.clientX - box.left) / box.width) * days.length))) - 1; };
  const step = (by: number) => setPicked((p) => Math.min(through - 1, Math.max(0, (p ?? (by > 0 ? -1 : through)) + by)));
  const average = Math.round(sum / through / 100) * 100;
  return (
    <div className="px-4 pt-3.5 pb-3">
      <div className="mb-3 flex items-baseline justify-between gap-3" aria-live="polite">
        <span className="text-sub text-second">{picked === null ? 'Average a day' : label(picked)}</span>
        <span className="font-semibold tabular-nums">{formatINR(picked === null ? average : days[picked]!)}</span>
      </div>
      <div className="flex">
        <div ref={plot} role="slider" tabIndex={0} aria-label="Spending each day" aria-valuemin={1} aria-valuemax={through} aria-valuenow={(picked ?? through - 1) + 1}
          aria-valuetext={picked === null ? `Average ${formatINR(average)} a day` : `${label(picked)}, ${formatINR(days[picked]!)}`}
          onKeyDown={(e: any) => { const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key as string]; if (by) { e.preventDefault(); step(by); } else if (e.key === 'Escape') setPicked(null); }}
          onPointerDown={(e: any) => { const i = at(e); setPicked(i === picked ? null : i); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* already gone */ } }}
          onPointerMove={(e: any) => { if (e.buttons) { const i = at(e); if (i !== picked && picked !== null) setPicked(i); } }}
          className="relative h-[150px] min-w-0 flex-1 touch-pan-y rounded-sm">
          {[0, 0.5, 1].map((n) => <span key={n} aria-hidden className="absolute inset-x-0 h-px bg-line" style={{ bottom: `${n * 100}%` }} />)}
          <div aria-hidden className="absolute inset-0 flex origin-bottom animate-growup items-end">
            {days.map((d, i) => (
              <span key={i} className="flex h-full flex-1 items-end justify-center px-px">
                <span className={`block w-full max-w-[24px] rounded-t-[4px] bg-pri transition-opacity duration-150 ${picked === null || picked === i ? '' : 'opacity-35'}`} style={{ height: d ? `max(3px, ${(d / top) * 100}%)` : 0 }} />
              </span>
            ))}
          </div>
        </div>
        <div aria-hidden className="relative ml-2 w-[46px] shrink-0 text-[11px] text-second tabular-nums">
          {[0, 0.5, 1].map((n) => <span key={n} className="absolute left-0 translate-y-1/2 leading-none" style={{ bottom: `${n * 100}%` }}>{tick(top * n, top)}</span>)}
        </div>
      </div>
      <div aria-hidden className="relative mt-1.5 mr-[54px] h-4 text-[11px] text-second">
        {[1, 8, 15, 22, 29].filter((d) => d <= days.length).map((d) => <span key={d} className="absolute -translate-x-1/2" style={{ left: `${((d - 0.5) / days.length) * 100}%` }}>{d}</span>)}
      </div>
      <table className="sr-only"><caption>Spending each day in {monthLabel(month)}</caption><tbody>{days.slice(0, through).map((d, i) => (d ? <tr key={i}><th scope="row">{label(i)}</th><td>{formatINR(d)}</td></tr> : null))}</tbody></table>
    </div>
  );
}

/** One glass column per month, each with its amount. Tap one to open that month. */
export function MonthBars({ rows, month, first, onPick }: { rows: { month: MonthKey; amount: Paise }[]; month: MonthKey; first: MonthKey; onPick: (m: MonthKey) => void }) {
  const top = Math.max(1, ...rows.map((r) => r.amount));
  return (
    <div className="flex gap-1 px-2.5 pt-3.5 pb-2">
      {rows.map((r) => {
        const on = r.month === month;
        return (
          <button key={r.month} type="button" disabled={r.month < first} aria-pressed={on} aria-label={`${monthLabel(r.month)}, ${formatINR(r.amount)}`} onClick={() => onPick(r.month)} className="flex min-w-0 flex-1 flex-col items-center rounded-[16px] px-1 active:bg-press">
            <span className="flex h-[138px] w-full flex-col items-center justify-end">
              <span className={`mb-1.5 text-[11.5px] whitespace-nowrap tabular-nums ${on ? 'font-semibold' : 'text-second'}`}>{r.amount ? shortINR(r.amount) : '–'}</span>
              <span className={`block w-full max-w-[34px] origin-bottom animate-growup rounded-[9px] ${on ? 'bg-pri' : 'bg-fill2'}`} style={{ height: r.amount ? Math.max(8, (r.amount / top) * 112) : 3 }} />
            </span>
            <span className={`py-1.5 text-[12.5px] ${on ? 'font-semibold' : 'text-second'}`}>{monthName(r.month).slice(0, 3)}</span>
          </button>
        );
      })}
    </div>
  );
}
