import { useState } from 'react';
import { IoInformationCircleOutline } from 'react-icons/io5';
import { monthName, monthOf, shiftMonth, type MonthKey } from '../lib/dates.ts';
import { budgetIn, toDecide, unspentIn } from '../lib/leftover.ts';
import { formatINR, type Paise } from '../lib/money.ts';
import { addToFund, decideLeftover, forgetLeftover, fundOf, patchSettings, savedIn, useStore } from '../lib/store.ts';
import type { Unspent } from '../lib/types.ts';
import { BigButton, Group, Row, Segmented } from '../ui/List.tsx';
import { DoneButton, Sheet, SheetBody } from '../ui/Sheet.tsx';
import { AmountSheet } from './Amount.tsx';

/** Kharchly keeps count and nothing else. This has to be clear before an amount goes in, and wherever the fund is shown. */
export const FundNote = ({ amount }: { amount?: Paise }) => (
  <p className="flex gap-2.5 rounded-[20px] bg-fill px-4 py-3 text-left text-sub"><IoInformationCircleOutline className="mt-px shrink-0 text-[19px] text-second" aria-hidden />
    <span><b className="font-semibold">Kharchly can't move money.</b> It only keeps count. Transfer {amount ? formatINR(amount) : 'the amount'} yourself to another bank account, a wallet, or cash you keep apart for emergencies.</span></p>
);
/** Notes an amount in the Emergency Fund. */
export function FundSheet({ amount, month, onClose }: { amount: Paise; month: MonthKey; onClose: () => void }) {
  const { data } = useStore(), fund = fundOf(data);
  return <AmountSheet title="Emergency Fund" start={amount} onClose={onClose} top={<FundNote />}
    check={(a) => (a > amount ? `${monthName(month)} left ${formatINR(amount)}.` : null)} hint={fund ? `${formatINR(savedIn(fund))} in it so far.` : 'This starts a goal called Emergency Fund. You can change its target under Money.'}
    action={(a) => (a > 0 ? `Add ${formatINR(a)}` : 'Enter an amount')} save={(a) => void addToFund(a, month)} />;
}

function Choose({ month, amount }: { month: MonthKey; amount: Paise }) {
  const [saving, setSaving] = useState(false), next = monthName(shiftMonth(month, 1));
  const quiet = 'flex min-h-12 w-full items-center justify-center rounded-full bg-fill px-4 font-medium active:bg-fill2';
  return (
    <>
      <div className="space-y-2.5">
        <BigButton onClick={() => setSaving(true)}>Put in Emergency Fund</BigButton>
        <button type="button" className={quiet} onClick={() => void decideLeftover(month, 'next')}>Add to {next}'s Budget</button>
        <button type="button" className="min-h-11 w-full font-medium text-second active:opacity-50" onClick={() => void decideLeftover(month, 'none')}>Leave It</button>
      </div>
      {saving && <FundSheet amount={amount} month={month} onClose={() => setSaving(false)} />}
    </>
  );
}
/** On Home in the first days of a month, when the last one left something. */
export function LeftoverCard() {
  const { today, data } = useStore(), open = toDecide(data, today);
  if (!open) return null;
  return (
    <section aria-label="Unspent budget" className="card mb-6 rounded-[28px] px-5 pt-4 pb-2.5 wide:max-w-[560px]">
      <h2 className="font-semibold">You have {formatINR(open.amount)} left from {monthName(open.month)}</h2>
      <p className="mt-0.5 mb-4 text-sub text-second">What should happen to it?</p>
      <Choose month={open.month} amount={open.amount} />
    </section>
  );
}

const MODES: { id: Unspent; label: string }[] = [{ id: 'ask', label: 'Ask me' }, { id: 'next', label: 'Carry over' }, { id: 'off', label: 'Do nothing' }];
export const unspentLabel = (u: Unspent): string => MODES.find((m) => m.id === u)!.label;
/** In Settings: what happens every month, and what happened to the last one. */
export function UnspentSheet({ onClose }: { onClose: () => void }) {
  const { today, data } = useStore(), { settings } = data;
  const now = monthOf(today), last = shiftMonth(now, -1), left = unspentIn(data, last), chosen = settings.leftovers.find((l) => l.month === last), budget = budgetIn(data, now);
  const moves = !chosen && budget !== null && budget.carried > 0; // by itself
  return (
    <Sheet title="Unspent Budget" onClose={onClose} leading={<span />} trailing={<DoneButton />}>
      <SheetBody>
        <Segmented label="When a month ends" value={settings.unspent} options={MODES} onChange={(unspent) => void patchSettings({ unspent, unspentFrom: unspent === 'next' ? now : null })} />
        <p className="mt-2.5 mb-5 px-2 text-center text-foot text-second">{settings.unspent === 'ask' ? 'Home asks at the start of each month: Emergency Fund, next month, or leave it.' : settings.unspent === 'next' ? `Whatever is left moves on to the next month, starting with what ${monthName(now)} leaves. Going over isn't held against you.` : 'Every month starts with the budget you set.'}</p>
        {left >= 100 && (chosen || moves ? (
          <Group title={monthName(last)}><Row title={`${formatINR(left)} ${chosen?.to === 'fund' ? 'was left. You put money in your Emergency Fund' : chosen?.to === 'none' ? 'was left, and stays as it is' : `went on to ${monthName(now)}`}`} />{chosen && (chosen.to !== 'fund' || !fundOf(data)) && <Row tint title="Choose Again" onClick={() => void forgetLeftover(last)} />}</Group>
        ) : <div className="card mb-3.5 rounded-[26px] px-4 pt-3.5 pb-1.5"><p className="mb-3.5">{formatINR(left)} is left from {monthName(last)}.</p><Choose month={last} amount={left} /></div>)}
      </SheetBody>
    </Sheet>
  );
}
