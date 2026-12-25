import { useRef, useState } from 'react';
import { daysInMonth, makeISO, monthName, parts, shiftMonth, shortDate, type MonthKey } from '../lib/dates.ts';
import { compare, running } from '../lib/insights.ts';
import { formatINR, type Paise } from '../lib/money.ts';
import type { Entry } from '../lib/types.ts';

const W = 340, H = 100;
/** A smooth line through the points that never dips below or jumps above them, so it can't suggest an amount that wasn't there. */
function smooth(p: [number, number][]): string {
  if (p.length < 2) return '';
  const slope = p.slice(1).map((b, i) => (b[1] - p[i]![1]) / (b[0] - p[i]![0]));
  const t = p.map((_, i) => { const a = slope[i - 1], b = slope[i]; return a === undefined ? b! : b === undefined ? a : a * b <= 0 ? 0 : (2 * a * b) / (a + b); });
  let d = `M${p[0]!.map((n) => n.toFixed(2)).join(' ')}`;
  for (let i = 1; i < p.length; i++) {
    const [x0, y0] = p[i - 1]!, [x1, y1] = p[i]!, third = (x1 - x0) / 3;
    d += `C${[x0 + third, y0 + t[i - 1]! * third, x1 - third, y1 - t[i]! * third, x1, y1].map((n) => n.toFixed(2)).join(' ')}`;
  }
  return d;
}

/** How spending has added up through the month, against the month before. Touch or drag along it to read a day. */
export function SpendChart({ entries, month, today }: { entries: Entry[]; month: MonthKey; today: string }) {
  const [picked, setPicked] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const { y, m } = parts(`${month}-01`);
  const count = daysInMonth(y, m);
  const through = today.startsWith(month) ? parts(today).d : count;
  const now = running(entries, month).slice(0, through);
  const prev = shiftMonth(month, -1);
  const old = running(entries, prev).slice(0, count);
  const hasOld = (old.at(-1) ?? 0) > 0;
  const against = compare(entries, month, today);
  const top = Math.max(now.at(-1) ?? 0, hasOld ? old.at(-1)! : 0, 1) * 1.08;
  const at = (v: Paise, i: number): [number, number] => [(i / (count - 1)) * W, H - (v / top) * (H - 3)];
  const line = now.map(at), end = picked ?? through - 1;
  const lead = at(now[end]!, end);
  const day = shortDate(makeISO(y, m, end + 1), `${month}-01`);
  const gap = against ? against.now - against.before : 0;
  const touch = (e: any) => { const box = plot.current!.getBoundingClientRect(); return Math.min(through - 1, Math.max(0, Math.round(((e.clientX - box.left) / box.width) * (count - 1)))); };
  return (
    <section className="mb-8 px-1">
      <div className="flex min-h-6 items-baseline justify-between gap-3" aria-live="polite">
        <h2 className={`shrink-0 text-sub ${picked === null ? 'text-second' : 'font-semibold'}`}>{picked === null ? 'Spending' : day}</h2>
        {picked !== null
          ? <span className="truncate text-sub"><b className="font-semibold tabular-nums">{formatINR(now[picked]!)}</b>{hasOld && <span className="text-second"> · {monthName(prev).slice(0, 3)} <span className="tabular-nums">{formatINR(old[Math.min(picked, old.length - 1)]!)}</span></span>}</span>
          : against && <span className="truncate text-sub text-second">{gap === 0 ? `Same as ${monthName(prev)}` : `${formatINR(Math.abs(gap))} ${gap > 0 ? 'more' : 'less'} than ${monthName(prev)}`}</span>}
      </div>
      <div ref={plot} role="slider" tabIndex={0} aria-label="Spending so far" aria-valuemin={1} aria-valuemax={through} aria-valuenow={end + 1} aria-valuetext={`${formatINR(now[end]!)} by ${day}`}
        onKeyDown={(e: any) => { const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key as string]; if (by) { e.preventDefault(); setPicked(Math.min(through - 1, Math.max(0, end + by))); } else if (e.key === 'Escape') setPicked(null); }}
        onPointerDown={(e: any) => { setPicked(touch(e)); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* already gone */ } }}
        onPointerMove={(e: any) => { if (e.buttons && picked !== null) setPicked(touch(e)); }} onPointerUp={() => setPicked(null)} onPointerCancel={() => setPicked(null)}
        className="relative mt-2.5 h-[104px] touch-pan-y">
        {/* The graph uncovers itself from the left: a window slides in while the drawing inside it stays put. */}
        <div key={month} aria-hidden className="absolute inset-x-0 -inset-y-3 animate-fillup overflow-hidden"><div className="absolute inset-x-0 inset-y-3 animate-unslip">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
          <defs><linearGradient id="spent" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--pri)" stopOpacity="0.2" /><stop offset="1" stopColor="var(--pri)" stopOpacity="0" /></linearGradient></defs>
          <path d={`M0 ${H}H${W}`} stroke="var(--line)" vectorEffect="non-scaling-stroke" />
          {hasOld && <path d={smooth(old.map(at))} fill="none" stroke="var(--second)" strokeOpacity="0.55" strokeWidth="1.4" strokeLinecap="round" strokeDasharray="1 5" vectorEffect="non-scaling-stroke" />}
          {line.length > 1 && <><path d={`${smooth(line)}L${line.at(-1)![0]} ${H}L0 ${H}z`} fill="url(#spent)" /><path d={smooth(line)} fill="none" stroke="var(--pri)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /></>}
        </svg>
        </div></div>
        {picked !== null && <span aria-hidden className="absolute inset-y-0 w-px bg-fill2" style={{ left: `${(lead[0] / W) * 100}%` }} />}
        <span aria-hidden className={`absolute size-2.5 -translate-1/2 rounded-full bg-pri shadow-[0_0_0_3px_var(--bg)] ${picked === null ? 'animate-[fade_300ms_700ms_both]' : ''}`} style={{ left: `${(lead[0] / W) * 100}%`, top: `${lead[1]}%` }} />
      </div>
      <div aria-hidden className="relative mt-2 h-4 text-[12px] text-second tabular-nums">
        <span>1 {monthName(month).slice(0, 3)}</span><span className="absolute right-0">{count}</span>
      </div>
    </section>
  );
}
