import type { ReactNode } from 'react';
import type { Paise } from '../lib/money.ts';
import { AmountDisplay, AmountPad, Fields, Keys, PAD_FORM, useAmount, useTypedKeys } from '../ui/AmountPad.tsx';
import { BigButton } from '../ui/List.tsx';
import { Sheet, useCloseSheet } from '../ui/Sheet.tsx';

interface Props {
  title: string; start: Paise; hint: string; top?: ReactNode;
  /** A reason the amount can't be used, or null. */
  check?: (amount: Paise) => string | null;
  allowZero?: boolean; action: (amount: Paise) => string; save: (amount: Paise) => void;
}
/** Asks for one amount with the app's own number pad, so no keyboard is involved. */
export const AmountSheet = ({ onClose, ...props }: Props & { onClose: () => void }) => <Sheet title={props.title} onClose={onClose}><Body {...props} /></Sheet>;

function Body({ start, hint, top, check, allowZero, action, save }: Props) {
  const close = useCloseSheet();
  const { raw, untouched, press, clear, amount } = useAmount(start);
  const problem = check?.(amount) ?? null;
  const ready = !problem && (amount > 0 || !!allowZero);
  const done = () => { if (ready) { save(amount); close(); } };
  const inside = useTypedKeys(press, done);
  return (
    <div ref={inside} className={`flex min-h-0 flex-col px-4 pb-4 ${PAD_FORM}`}>
      <Fields>
      {top && <div className="pt-1">{top}</div>}
      <div className="flex min-h-[92px] items-center justify-center"><AmountDisplay raw={raw} untouched={untouched} /></div>
      <p aria-live="polite" className={`min-h-10 px-3 pb-2 text-center text-foot ${problem ? 'text-danger' : 'text-second'}`}>{problem ?? hint}</p>
      </Fields><Keys>
      <AmountPad press={press} clear={clear} className="h-[230px] side:h-[188px]" />
      <div className="pt-2.5"><BigButton disabled={!ready} onClick={done}>{action(amount)}</BigButton></div>
      </Keys>
    </div>
  );
}
