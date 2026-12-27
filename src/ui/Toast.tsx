import { useSyncExternalStore } from 'react';

interface Note { id: number; text: string; action?: { label: string; run: () => void } }
let note: Note | null = null;
let timer = 0;
const subs = new Set<() => void>();
const emit = () => { for (const s of subs) s(); };

/** What is being said right now, if anything. */
export const toastNow = (): Note | null => note;
export function toast(text: string, action?: Note['action']) {
  note = { id: Date.now(), text, ...(action ? { action } : {}) };
  clearTimeout(timer);
  timer = window.setTimeout(() => { note = null; emit(); }, action ? 6000 : 4000);
  emit();
}

export function ToastHost() {
  const n = useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => note);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-[calc(92px+env(safe-area-inset-bottom))] z-40 flex justify-center">
      {n && (
        <div key={n.id} className="glass relative animate-rise pointer-events-auto flex min-h-11 max-w-md items-center gap-3 rounded-[22px] py-1 pr-2 pl-4 text-sub">
          <span className="py-1.5 pr-2">{n.text}</span>
          {n.action && (
            <button type="button" className="min-h-11 shrink-0 px-3 font-semibold text-tint active:opacity-50"
              onClick={() => { n.action?.run(); note = null; emit(); }}>{n.action.label}</button>
          )}
        </div>
      )}
    </div>
  );
}
