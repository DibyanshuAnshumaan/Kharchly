import { useEffect, useRef, useState } from 'react';
import { IoAdd, IoCalendar, IoCalendarOutline, IoHome, IoHomeOutline, IoPieChart, IoPieChartOutline, IoTime, IoTimeOutline, IoWallet, IoWalletOutline } from 'react-icons/io5';
import { TABS, type Tab } from './nav.ts';

/** An outline, and a filled one for the chosen tab. */
const ICON: Record<Tab, [(p: any) => any, (p: any) => any]> = { home: [IoHomeOutline, IoHome], history: [IoTimeOutline, IoTime], bills: [IoCalendarOutline, IoCalendar], insights: [IoPieChartOutline, IoPieChart], money: [IoWalletOutline, IoWallet] };
const PAD = 4; // space between the bar's edge and the droplet
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
const place = (x: string, sx = 1, sy = 1) => `translateX(${x}) scale(${sx}, ${sy})`;

/**
 * Tap a tab, or slide along the bar as in iOS: the droplet follows the finger, stretches with
 * speed, lights up the tab under it, and opens that tab when the finger lifts.
 */
export function TabBar({ tab, goTab, add }: { tab: Tab; goTab: (t: Tab) => void; add: () => void }) {
  const index = TABS.findIndex((t) => t.id === tab);
  const [over, setOver] = useState<number | null>(null); // the tab under a sliding finger
  const bar = useRef<HTMLElement>(null);
  const drop = useRef<HTMLSpanElement>(null);
  const slide = useRef<{ id: number; startX: number; left: number; slot: number; x: number; t: number; speed: number; on: boolean; at: number } | null>(null);
  const slid = useRef(false);
  const calm = useRef(0);
  const lit = over ?? index;

  const rest = (to: number, sx = 1, sy = 1) => {
    const d = drop.current; if (!d) return;
    d.style.transition = '';
    d.style.transform = place(`${to * 100}%`, sx, sy);
  };
  useEffect(() => { if (!slide.current?.on) rest(index); }, [index]);

  const follow = (s: NonNullable<typeof slide.current>) => {
    const d = drop.current; if (!d) return;
    const most = s.slot * (TABS.length - 1);
    const raw = s.x - s.left - PAD - s.slot / 2;
    const x = raw < 0 ? raw * 0.18 : raw > most ? most + (raw - most) * 0.18 : raw; // gives a little at the ends
    const stretch = clamp(Math.abs(s.speed) * 0.16, 0, 0.24);
    d.style.transform = place(`${x.toFixed(1)}px`, 1.1 + stretch, 1.12 - stretch * 0.5);
    const at = clamp(Math.round(raw / s.slot), 0, TABS.length - 1);
    if (at !== s.at) { s.at = at; setOver(at); }
  };
  const down = (e: any) => {
    if (e.button !== 0 || slide.current) return;
    const box = bar.current!.getBoundingClientRect();
    slid.current = false;
    slide.current = { id: e.pointerId, startX: e.clientX, left: box.left, slot: (box.width - PAD * 2) / TABS.length, x: e.clientX, t: e.timeStamp, speed: 0, on: false, at: index };
    rest(index, 1.06, 1.08); // the droplet swells under a press
  };
  const move = (e: any) => {
    const s = slide.current; if (!s || e.pointerId !== s.id) return;
    if (!s.on) {
      if (Math.abs(e.clientX - s.startX) < 6) return;
      s.on = true; slid.current = true;
      bar.current!.setPointerCapture(e.pointerId);
      // Glide to the finger first, then stick to it.
      if (drop.current) drop.current.style.transition = 'transform 160ms cubic-bezier(0.32, 0.72, 0, 1)';
      setTimeout(() => { if (slide.current === s && drop.current) drop.current.style.transition = 'transform 40ms linear'; }, 150);
    }
    const gap = Math.max(1, e.timeStamp - s.t);
    s.speed = s.speed * 0.6 + ((e.clientX - s.x) / gap) * 0.4;
    s.x = e.clientX; s.t = e.timeStamp;
    follow(s);
    clearTimeout(calm.current);
    calm.current = window.setTimeout(() => { if (slide.current === s) { s.speed = 0; follow(s); } }, 70); // relaxes when the finger pauses
  };
  const up = (e: any) => {
    const s = slide.current; if (!s || e.pointerId !== s.id) return;
    slide.current = null; clearTimeout(calm.current);
    const to = s.on && e.type !== 'pointercancel' ? s.at : index;
    setOver(null);
    rest(to);
    if (s.on && to !== index) goTab(TABS[to]!.id);
  };

  return (
    <>
      <div aria-hidden className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-[calc(64px+env(safe-area-inset-bottom))] bg-linear-to-t from-bg to-transparent" />
      <div className="tabbar-pos pointer-events-none fixed inset-x-0 z-30 mx-auto flex max-w-[560px] items-center gap-2.5 px-3.5">
        <nav ref={bar} aria-label="Tabs" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          className="glass pointer-events-auto relative flex h-[62px] flex-1 touch-none rounded-full p-1 select-none">
          <span ref={drop} aria-hidden className="lens absolute top-1 bottom-1 left-1 rounded-full transition-transform duration-[460ms] ease-spring"
            style={{ width: `calc((100% - ${PAD * 2}px) / ${TABS.length})` }} />
          {TABS.map(({ id, label }, i) => { const Icon = ICON[id][i === lit ? 1 : 0]; return (
            <button key={id} type="button" aria-current={id === tab ? 'page' : undefined} onClick={() => { if (!slid.current) goTab(id); slid.current = false; }}
              className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[10.5px] transition-[color] duration-150 ${i === lit ? 'font-semibold text-label' : 'font-medium text-second'}`}>
              <Icon className="text-[23px]" aria-hidden />{label}
            </button>
          ); })}
        </nav>
        <button type="button" onClick={add} aria-label="Add expense" className="glass-tint pointer-events-auto relative flex size-[62px] shrink-0 items-center justify-center rounded-full text-[32px] text-onpri transition-[scale] duration-300 ease-spring active:scale-90"><IoAdd aria-hidden /></button>
      </div>
    </>
  );
}
