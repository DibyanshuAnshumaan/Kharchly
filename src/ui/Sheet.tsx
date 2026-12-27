import { IoCheckmark, IoClose } from 'react-icons/io5';
import { createContext, useCallback, useContext, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

const CloseContext = createContext<() => void>(() => {});
/** Slides the surrounding sheet away. */
export const useCloseSheet = () => useContext(CloseContext);

// While a sheet is open the page behind stays still.
let sheets = 0;
function setOpen(by: number) {
  sheets += by;
  document.documentElement.classList.toggle('locked', sheets > 0);
}

// Android's Back button closes a dialog by itself in newer browsers (Chrome 126, Samsung Internet 28, Firefox 149).
// In older ones Back would leave the page behind the sheet, so there every sheet puts one extra step into the history for Back to use up.
const stack: (() => void)[] = [];
const helpBack = document.documentElement.dataset.os === 'android' && !('CloseWatcher' in window);
let onStep = false;
const addStep = () => { if (helpBack && !onStep) { onStep = true; history.pushState({ ...history.state, step: true }, ''); } };
if (helpBack) addEventListener('popstate', () => {
  const was = onStep;
  onStep = history.state?.step === true;
  if (!was || onStep) return;
  const top = stack.at(-1);
  if (!top) { history.back(); return; } // a step left over from a sheet that was closed another way
  if (stack.length > 1) addStep();
  top();
});

function useDialog(onClosed: () => void, open = true) {
  const ref = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  useLayoutEffect(() => {
    if (!open) return;
    const d = ref.current!;
    const before = document.activeElement as HTMLElement | null;
    d.showModal();
    setOpen(1);
    const onBack = () => close();
    stack.push(onBack); addStep();
    // The browser may close a dialog without asking first, for example after two quick presses of Back.
    let gone = false;
    d.addEventListener('close', () => { if (gone || closing.current) return; closing.current = true; setOpen(-1); onClosed(); });
    panel.current?.focus({ preventScroll: true }); // never pops the keyboard up by itself
    // Draw it below the screen first, then let it slide in.
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => d.setAttribute('data-open', '')); });
    return () => { gone = true; stack.splice(stack.indexOf(onBack), 1); cancelAnimationFrame(frame); if (d.open) d.close(); if (!closing.current) setOpen(-1); before?.focus?.({ preventScroll: true }); };
  }, [open]);
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const typing = document.activeElement as HTMLElement | null;
    if (typing?.matches?.('input, textarea')) typing.blur();
    ref.current?.setAttribute('data-closing', '');
    setOpen(-1);
    window.setTimeout(onClosed, matchMedia('(prefers-reduced-motion: reduce)').matches ? 10 : 210);
  }, []);
  return { ref, panel, close };
}

/**
 * iOS sheet. Short ones float on glass above the bottom edge; tall ones fill the screen.
 * Swipe the top edge down, tap outside, press Escape or use the cross to close.
 */
export function Sheet({ title, onClose, leading, trailing, children, tall = false, open = true }: {
  /** False only makes it ready, out of sight, so that opening it takes no time. */ open?: boolean;
  title: string; onClose: () => void; leading?: ReactNode; trailing?: ReactNode; children: ReactNode; tall?: boolean;
}) {
  const { ref, panel, close } = useDialog(onClose, open);
  const titleId = useId();
  const drag = useRef<{ y: number; t: number } | null>(null);
  const move = (dy: number) => { if (panel.current) { panel.current.style.transition = 'none'; panel.current.style.transform = `translateY(${Math.max(0, dy)}px)`; } };
  const end = (e: any) => {
    const d = drag.current; drag.current = null;
    if (!d || !panel.current) return;
    const dy = e.clientY - d.y;
    const speed = dy / Math.max(1, e.timeStamp - d.t);
    panel.current.style.transition = '';
    if (e.type !== 'pointercancel' && (dy > 130 || (dy > 24 && speed > 0.55))) { close(); return; }
    panel.current.style.transition = 'transform 280ms cubic-bezier(0.32,0.72,0,1)';
    panel.current.style.transform = '';
  };
  return (
    <CloseContext value={close}>
      <dialog ref={ref} aria-labelledby={titleId}
        onCancel={(e: any) => { if (e.target !== ref.current) return; e.preventDefault(); close(); }}
        onMouseDown={(e: any) => { if (e.target === ref.current) close(); }}>
        <div ref={panel} tabIndex={-1} className={`sheet mx-auto flex flex-col outline-none ${tall ? 'sheet-tall' : 'sheet-float'}`}>
          <div className="shrink-0 touch-none select-none"
            onPointerDown={(e: any) => { if (e.target.closest('button,input,label')) return; drag.current = { y: e.clientY, t: e.timeStamp }; e.currentTarget.setPointerCapture(e.pointerId); }}
            onPointerMove={(e: any) => { if (drag.current) move(e.clientY - drag.current.y); }}
            onPointerUp={end} onPointerCancel={end}>
            <div className="grab mx-auto mt-1.5 h-[5px] w-9 rounded-full bg-fill2" />
            <div className="grid min-h-13 grid-cols-[1fr_auto_1fr] items-center px-3.5">
              <div className="justify-self-start">{leading ?? <CloseButton />}</div>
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

/** Round glass button for the top of a sheet or page. */
export function RoundButton({ label, onClick, disabled, prominent, danger, children }: { label: string; onClick: () => void; disabled?: boolean; prominent?: boolean; danger?: boolean; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} disabled={disabled}
      className={`relative flex size-11 items-center justify-center rounded-full text-[22px] active:opacity-70 ${disabled ? 'glass-flat text-second opacity-55' : prominent ? 'glass-tint text-onpri' : `glass-flat ${danger ? 'text-danger' : 'text-label'}`}`}>{children}</button>
  );
}
const CloseButton = () => <RoundButton label="Cancel" onClick={useCloseSheet()}><IoClose aria-hidden /></RoundButton>;
export const DoneButton = () => <RoundButton prominent label="Done" onClick={useCloseSheet()}><IoCheckmark aria-hidden /></RoundButton>;

export function TextButton({ children, onClick, disabled, strong, danger, label }: { children: ReactNode; onClick: () => void; disabled?: boolean; strong?: boolean; danger?: boolean; label?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label}
      className={`flex min-h-11 min-w-11 items-center justify-center px-2.5 text-body active:opacity-40 disabled:text-second disabled:opacity-60 ${strong ? 'font-semibold' : 'font-medium'} ${danger ? 'text-danger' : 'text-tint'}`}>
      {children}
    </button>
  );
}
/** Text on a glass capsule, for the top corner of a page or sheet. */
export const GlassTextButton = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="glass-flat relative flex min-h-11 items-center rounded-full px-4 font-medium active:opacity-70">{children}</button>
);

/** Scrolling body for form sheets. Leaves room for the keyboard. */
export const SheetBody = ({ children }: { children: ReactNode }) => (
  <div data-scroll="" className="sheet-body flex-1 overflow-y-auto overscroll-contain px-4 pt-2">{children}</div>
);

// ---------- alerts ----------
interface Choice { value: string; label: string; look?: 'main' | 'danger' }
interface Ask { title: string; message?: ReactNode; choices: Choice[]; stacked?: boolean; done: (answer: string | null) => void }
let current: Ask | null = null;
const subs = new Set<() => void>();
const setAsk = (a: Ask | null) => { current = a; for (const s of subs) s(); };
/** Asks something with several answers, one under the other. Gives null when the person backs out. */
export const askChoice = (a: Pick<Ask, 'title' | 'message' | 'choices'>): Promise<string | null> => new Promise((done) => setAsk({ ...a, stacked: true, done }));
export const askConfirm = ({ confirm, danger, only, ...a }: { title: string; message?: string; confirm: string; danger?: boolean; only?: boolean }): Promise<boolean> =>
  new Promise((done) => setAsk({ ...a, choices: [...(only ? [] : [{ value: 'no', label: 'Cancel' }]), { value: 'yes', label: confirm, look: danger ? 'danger' : 'main' }], done: (v) => done(v === 'yes') }));

export function AlertHost() {
  const ask = useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => current);
  return ask ? <Alert key={ask.title} ask={ask} /> : null;
}
function Alert({ ask }: { ask: Ask }) {
  const [answer] = useState<{ value: string | null }>({ value: null });
  const { ref, panel, close } = useDialog(() => { setAsk(null); ask.done(answer.value); });
  const reply = (value: string | null) => { answer.value = value; close(); };
  const id = useId();
  return (
    <dialog ref={ref} role="alertdialog" aria-labelledby={id} onCancel={(e: any) => { e.preventDefault(); reply(null); }}>
      <div ref={panel} tabIndex={-1} className="alert glass-panel absolute inset-0 m-auto h-fit w-[304px] rounded-[34px] p-4 outline-none">
        <h2 id={id} className="px-2 pt-1 text-body font-semibold">{ask.title}</h2>
        {ask.message && <div className="px-2 pt-1.5 text-sub text-second">{ask.message}</div>}
        <div className={`mt-4 flex gap-2 ${ask.stacked ? 'flex-col' : ''}`}>
          {ask.choices.map((c) => (
            <button key={c.value} type="button" onClick={() => reply(c.value)} className={`min-h-12 rounded-full px-3 active:opacity-60 ${ask.stacked ? '' : 'flex-1'} ${c.look === 'main' ? 'relative glass-tint font-semibold text-onpri' : c.look === 'danger' ? 'bg-fill font-semibold text-danger' : 'bg-fill font-medium'}`}>{c.label}</button>
          ))}
        </div>
      </div>
    </dialog>
  );
}
