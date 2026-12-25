import { useRef, type RefObject } from 'react';

/**
 * Reading a graph with a finger. A touch counts only once it moves sideways, or lifts without moving, so
 * scrolling the page past a graph never disturbs it. `at` turns a place from 0 to 1 into a day.
 */
export function useScrub(plot: RefObject<HTMLElement | null>, at: (place: number) => number, picked: number | null, setPicked: (i: number | null) => void, keep: boolean) {
  const touch = useRef<{ x: number; y: number; on: boolean } | null>(null);
  const day = (e: any) => { const box = plot.current!.getBoundingClientRect(); return at(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width))); };
  return {
    onPointerDown: (e: any) => { if (e.button === 0) touch.current = { x: e.clientX, y: e.clientY, on: false }; },
    onPointerMove: (e: any) => {
      const t = touch.current; if (!t) return;
      if (!t.on) {
        const dx = Math.abs(e.clientX - t.x);
        if (dx < 6 || dx < Math.abs(e.clientY - t.y)) return;
        t.on = true;
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* already gone */ }
      }
      const i = day(e); if (i !== picked) setPicked(i);
    },
    onPointerUp: (e: any) => { const t = touch.current; touch.current = null; if (!t) return; if (t.on) { if (!keep) setPicked(null); } else { const i = day(e); setPicked(i === picked ? null : i); } },
    onPointerCancel: () => { if (touch.current?.on && !keep) setPicked(null); touch.current = null; },
  };
}
