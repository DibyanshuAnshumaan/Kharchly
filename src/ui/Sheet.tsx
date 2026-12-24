import { createContext, useCallback, useContext, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

const CloseContext = createContext<() => void>(() => {});
/** Slides the surrounding sheet away. */
export const useCloseSheet = () => useContext(CloseContext);
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function useDialog(onClosed: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  useLayoutEffect(() => {
    const d = ref.current!;
    const before = document.activeElement as HTMLElement | null;
    d.showModal();
    panel.current?.focus({ preventScroll: true }); // never pops the keyboard up by itself
    return () => { if (d.open) d.close(); before?.focus?.({ preventScroll: true }); };
  }, []);
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    ref.current?.setAttribute('data-closing', '');
    window.setTimeout(onClosed, still() ? 10 : 270);
  }, []);
  return { ref, panel, close };
}

/** iOS bottom sheet: swipe the top edge down, tap outside, press Escape or use Cancel to close. */
export function Sheet({ title, onClose, leading, trailing, children, tall = false }: {
  title: string; onClose: () => void; leading?: ReactNode; trailing?: ReactNode; children: ReactNode; tall?: boolean;
}) {
  const { ref, panel, close } = useDialog(onClose);
  const titleId = useId();
  const drag = useRef<{ y: number; t: number } | null>(null);
  const move = (dy: number) => { if (panel.current) { panel.current.style.transition = 'none'; panel.current.style.animation = 'none'; panel.current.style.transform = `translateY(${Math.max(0, dy)}px)`; } };
  const end = (e: any) => {
    const d = drag.current; drag.current = null;
    if (!d || !panel.current) return;
    const dy = e.clientY - d.y;
    const speed = dy / Math.max(1, e.timeStamp - d.t);
    panel.current.style.transition = '';
    if (e.type !== 'pointercancel' && (dy > 130 || (dy > 24 && speed > 0.55))) { close(); return; }
    panel.current.style.transition = 'transform 320ms cubic-bezier(0.32,0.72,0,1)';
    panel.current.style.transform = '';
  };
  return (
    <CloseContext value={close}>
    <dialog ref={ref} aria-labelledby={titleId}
      onCancel={(e: any) => { if (e.target !== ref.current) return; e.preventDefault(); close(); }}
      onMouseDown={(e: any) => { if (e.target === ref.current) close(); }}>
      <div ref={panel} tabIndex={-1}
        className={`sheet absolute inset-x-0 bottom-0 mx-auto flex max-w-[560px] flex-col rounded-t-[34px] bg-bg outline-none ${tall ? 'h-[calc(100dvh-10px-env(safe-area-inset-top))]' : 'max-h-[calc(100dvh-10px-env(safe-area-inset-top))]'}`}>
        <div className="shrink-0 touch-none select-none"
          onPointerDown={(e: any) => { if (e.target.closest('button,input,label')) return; drag.current = { y: e.clientY, t: e.timeStamp }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e: any) => { if (drag.current) move(e.clientY - drag.current.y); }}
          onPointerUp={end} onPointerCancel={end}>
          <div className="mx-auto mt-1.5 h-[5px] w-9 rounded-full bg-fill2" />
          <div className="grid min-h-12 grid-cols-[1fr_auto_1fr] items-center px-2">
            <div className="justify-self-start">{leading ?? <TextButton onClick={close}>Cancel</TextButton>}</div>
            <h2 id={titleId} className="px-2 text-center text-body font-semibold">{title}</h2>
            <div className="justify-self-end">{trailing}</div>
          </div>
        </div>
        {children}
      </div>
    </dialog>
    </CloseContext>
  );
}

export function TextButton({ children, onClick, disabled, strong, danger, label }: { children: ReactNode; onClick: () => void; disabled?: boolean; strong?: boolean; danger?: boolean; label?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label}
      className={`flex min-h-11 min-w-11 items-center justify-center px-2.5 text-body transition-opacity active:opacity-40 disabled:text-second disabled:opacity-60 ${strong ? 'font-semibold' : 'font-medium'} ${danger ? 'text-danger' : 'text-tint'}`}>
      {children}
    </button>
  );
}

/** Scrolling body for form sheets. Leaves room for the keyboard. */
export const SheetBody = ({ children }: { children: ReactNode }) => (
  <div className="flex-1 overflow-y-auto overscroll-contain px-4 pt-2 pb-[calc(28px+env(safe-area-inset-bottom)+var(--kb,0px))]">{children}</div>
);

// ---------- alerts ----------
interface Ask { title: string; message?: string; confirm: string; danger?: boolean; only?: boolean; done: (ok: boolean) => void }
let current: Ask | null = null;
const subs = new Set<() => void>();
const setAsk = (a: Ask | null) => { current = a; for (const s of subs) s(); };
export const askConfirm = (a: Omit<Ask, 'done'>): Promise<boolean> => new Promise((done) => setAsk({ ...a, done }));

export function AlertHost() {
  const ask = useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => current);
  return ask ? <Alert key={ask.title} ask={ask} /> : null;
}
function Alert({ ask }: { ask: Ask }) {
  const [answer] = useState<{ ok: boolean }>({ ok: false });
  const { ref, panel, close } = useDialog(() => { setAsk(null); ask.done(answer.ok); });
  const reply = (ok: boolean) => { answer.ok = ok; close(); };
  const id = useId();
  return (
    <dialog ref={ref} role="alertdialog" aria-labelledby={id} onCancel={(e: any) => { e.preventDefault(); reply(false); }}>
      <div ref={panel} tabIndex={-1} className="alert absolute inset-0 m-auto h-fit w-[300px] rounded-[30px] bg-cell p-4 outline-none">
        <h2 id={id} className="px-2 pt-1 text-body font-semibold">{ask.title}</h2>
        {ask.message && <p className="px-2 pt-1.5 text-sub text-second">{ask.message}</p>}
        <div className="mt-4 flex gap-2">
          {!ask.only && <button type="button" onClick={() => reply(false)} className="min-h-12 flex-1 rounded-full bg-fill font-medium active:opacity-60">Cancel</button>}
          <button type="button" onClick={() => reply(true)} className={`min-h-12 flex-1 rounded-full font-semibold active:opacity-60 ${ask.danger ? 'bg-fill text-danger' : 'bg-tint text-ontint'}`}>{ask.confirm}</button>
        </div>
      </div>
    </dialog>
  );
}
