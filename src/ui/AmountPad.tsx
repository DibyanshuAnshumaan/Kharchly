import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { IoBackspaceOutline } from 'react-icons/io5';
import { buzz } from './buzz.ts';
import { formatTyped, paiseToTyped, pressKey, typedToPaise, type PadKey, type Paise } from '../lib/money.ts';
import { groupThree } from '../lib/trips.ts';

const KEYS: PadKey[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'];

/** The typed amount, plus the pad and the real keyboard that change it. */
export function useAmount(start: Paise) {
  const [raw, setRaw] = useState(paiseToTyped(start));
  const [untouched, setUntouched] = useState(start > 0); // the first digit replaces the old amount
  const fresh = useRef(start > 0);
  const press = useCallback((key: PadKey) => {
    const replace = fresh.current && key !== 'back';
    fresh.current = false;
    setUntouched(false);
    setRaw((r) => pressKey(replace ? '' : r, key));
  }, []);
  const clear = useCallback(() => { fresh.current = false; setUntouched(false); setRaw(''); }, []);
  /** Shows another amount, which the first digit replaces. */
  const put = useCallback((p: Paise) => { fresh.current = p > 0; setUntouched(p > 0); setRaw(paiseToTyped(p)); }, []);
  return { raw, untouched, press, clear, put, amount: typedToPaise(raw) };
}

/** Lets a real keyboard type into the pad of the front sheet. Put the returned ref on something inside that sheet. */
export function useTypedKeys(press: (k: PadKey) => void, enter: () => void) {
  const inside = useRef<HTMLDivElement>(null);
  const latest = useRef(enter); latest.current = enter;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const front = [...document.querySelectorAll('dialog[open]')].at(-1);
      if (e.metaKey || e.ctrlKey || e.altKey || el.matches('input:not([type=radio])') || inside.current?.closest('dialog') !== front) return;
      if (/^[0-9.]$/.test(e.key)) press(e.key as PadKey);
      else if (e.key === 'Backspace') press('back');
      else if (e.key === 'Enter' && el.tagName !== 'BUTTON') latest.current();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return inside;
}

export function AmountDisplay({ raw, untouched, code }: { raw: string; untouched: boolean; /** Another currency than rupees. */ code?: string | undefined }) {
  const [whole = '', ...cents] = raw.split('.');
  const shown = code ? [groupThree(whole || '0'), ...cents].join('.') : formatTyped(raw);
  const size = shown.length > 10 ? 'text-[42px] short:text-[38px]' : shown.length > 7 ? 'text-[54px] short:text-[44px]' : 'text-[70px] short:text-[46px]';
  return (
    <output aria-label="Amount" aria-live="polite" className={`${size} rounded-[22px] px-3.5 py-0.5 leading-none font-semibold tracking-[-0.045em] tabular-nums ${raw ? '' : 'text-second/60'} ${untouched ? 'bg-fill' : ''}`}>
      <span className={`align-[0.3em] font-medium tracking-normal text-second ${code ? 'mr-2 text-[0.4em]' : 'mr-1 text-[0.56em]'}`}>{code ?? '₹'}</span>{shown}
    </output>
  );
}

/** What is filled in, and the pad with its button. One under the other, or side by side on a phone held sideways. */
export const Fields = ({ children }: { children: ReactNode }) => <div className="contents side:flex side:min-h-0 side:min-w-0 side:flex-1 side:flex-col side:overflow-x-hidden side:overflow-y-auto side:px-4">{children}</div>;
export const Keys = ({ children }: { children: ReactNode }) => <div className="contents side:flex side:w-[44%] side:shrink-0 side:flex-col side:justify-center">{children}</div>;
export const PAD_FORM = 'side:flex-row side:gap-1 side:pl-0';

export const AmountPad = memo(({ press, clear, className = '' }: { press: (k: PadKey) => void; clear: () => void; className?: string }) => (
  <div className={`grid touch-manipulation grid-cols-3 grid-rows-4 gap-1 ${className}`}>
    {KEYS.map((k) => <PadButton key={k} k={k} press={press} clear={clear} />)}
  </div>
));

/** Reacts as the finger lands, so fast typing with two thumbs never drops a digit. */
function PadButton({ k, press, clear }: { k: PadKey; press: (k: PadKey) => void; clear: () => void }) {
  const hold = useRef(0);
  const stop = () => clearTimeout(hold.current);
  return (
    <button type="button" aria-label={k === 'back' ? 'Delete digit' : k === '.' ? 'Decimal point' : k}
      onPointerDown={(e: any) => { if (e.button !== 0) return; press(k); buzz(); if (k === 'back') hold.current = window.setTimeout(clear, 500); }}
      onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop}
      onClick={(e: any) => { if (e.detail === 0) press(k); }}
      className={`flex min-h-11 touch-manipulation items-center justify-center rounded-full text-[28px] active:bg-fill2 ${k === 'back' ? 'text-second' : ''}`}>
      {k === 'back' ? <IoBackspaceOutline aria-hidden /> : k}
    </button>
  );
}
