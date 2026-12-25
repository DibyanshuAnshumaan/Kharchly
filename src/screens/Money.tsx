import { useEffect, useState } from 'react';
import { IoArrowDown, IoSwapHorizontal, IoTrashOutline } from 'react-icons/io5';
import { activityOf, balanceOf, type Activity } from '../lib/balance.ts';
import { clockTime, dayLabel } from '../lib/dates.ts';
import { useAccounts } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { deleteFlow, owedBy, saveFlow, setBalance, useStore } from '../lib/store.ts';
import { CASH, isCard, KINDS, type Flow, type Person, type Place } from '../lib/types.ts';
import { AmountDisplay, AmountPad, useAmount, useTypedKeys } from '../ui/AmountPad.tsx';
import { EntryRow } from '../ui/EntryRow.tsx';
import { BigButton, Empty, Group, Row } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { PlacePicker, WhenPill } from '../ui/Pickers.tsx';
import { askConfirm, GlassTextButton, RoundButton, Sheet, useCloseSheet } from '../ui/Sheet.tsx';
import { SwipeRow } from '../ui/SwipeRow.tsx';
import { toast } from '../ui/Toast.tsx';
import { Glyph } from '../ui/icons.tsx';
import { useBack, useUI } from '../ui/nav.ts';
import { AmountSheet } from './Amount.tsx';
import { GoalsSection } from './Goals.tsx';
import { AccountSheet, AddRow } from './Manage.tsx';
import { PeopleSection } from './People.tsx';

type Kind = 'in' | 'move' | 'back';
export const usePlaces = () => {
  const { active, find } = useAccounts();
  return { all: [...active.map((a) => ({ id: a.id, name: a.name, card: isCard(a), kind: KINDS.find((k) => k.id === a.kind)?.label })), { id: CASH, name: 'Cash', card: false, kind: undefined }], name: (p: Place | null) => (p === CASH ? 'Cash' : find(p)?.name ?? 'Removed account') };
};
const PlaceIcon = ({ place }: { place: Place }) => { const { find } = useAccounts(); return <span className="flex size-[38px] shrink-0 items-center justify-center rounded-full bg-fill text-[19px]"><Glyph name={place === CASH ? 'cash' : isCard(find(place)) ? 'card' : 'bank'} /></span>; };
const pageOf = (place: Place) => `place-${encodeURIComponent(place)}`;

export function Money() {
  const { data } = useStore();
  const { push } = useUI();
  const { all } = usePlaces();
  const [flow, setFlow] = useState<Kind | null>(null);
  const [adding, setAdding] = useState(false);
  const rows = all.map((p) => ({ ...p, balance: balanceOf(p.id, data) }));
  const banks = rows.filter((r) => !r.card), cards = rows.filter((r) => r.card);
  const known = banks.filter((r) => r.balance !== null);
  const sum = known.reduce((n, r) => n + (r.balance ?? 0), 0);
  const owed = cards.reduce((n, r) => n - (r.balance ?? 0), 0);
  const missing = banks.length - known.length;
  return (
    <Page title="Money">
      <section className="mb-7 rounded-[28px] bg-cell p-5">
        {known.length > 0 ? (
          <>
            <h2 className="text-sub text-second">You have</h2>
            <BigMoney value={sum} />
            <p className="mt-1.5 text-sub text-second">{missing === 0 ? 'In your accounts and cash' : `In ${known.map((r) => r.name).join(' and ')}`}</p>
            {owed > 0 && <p className="mt-0.5 text-sub text-second">You owe <span className="font-semibold text-label">{formatINR(owed)}</span> on {cards.length === 1 ? cards[0]!.name : 'credit cards'}</p>}
          </>
        ) : (
          <>
            <h2 className="text-section font-bold">See what's in each account</h2>
            <p className="mt-1 text-sub text-second">Tap an account or Cash below and enter what it holds today. Expenses lower it, and money you receive raises it.</p>
          </>
        )}
        <div className="mt-4 flex gap-2">
          <FlowButton icon={<IoArrowDown aria-hidden />} onClick={() => setFlow('in')}>Money In</FlowButton>
          <FlowButton icon={<IoSwapHorizontal aria-hidden />} disabled={all.length < 2} onClick={() => setFlow('move')}>Move</FlowButton>
        </div>
      </section>
      <Group title="Accounts" footer="An expense with no account chosen doesn't change any balance.">
        {banks.map((r) => (
          <Row key={r.id} icon={<PlaceIcon place={r.id} />} title={r.name} subtitle={r.kind} onClick={() => push(pageOf(r.id))} chevron
            value={r.balance === null ? <span className="text-second">Not set</span> : <span className={`tabular-nums ${r.balance < 0 ? 'text-danger' : ''}`}>{formatINR(r.balance)}</span>} />
        ))}
        <AddRow label="Add Account" onClick={() => setAdding(true)} />
      </Group>
      {cards.length > 0 && (
        <Group title="Credit cards" footer="Paying a card's bill is a move from your bank. It isn't counted as spending again.">
          {cards.map((r) => (
            <Row key={r.id} icon={<PlaceIcon place={r.id} />} title={r.name} onClick={() => push(pageOf(r.id))} chevron
              value={r.balance === null ? <span className="text-second">Not set</span> : <Owed balance={r.balance} />} />
          ))}
        </Group>
      )}
      <PeopleSection />
      <GoalsSection />
      {flow && <FlowSheet kind={flow} onClose={() => setFlow(null)} />}
      {adding && <AccountSheet onClose={() => setAdding(false)} />}
    </Page>
  );
}

const FlowButton = ({ icon, children, onClick, disabled }: { icon: any; children: any; onClick: () => void; disabled?: boolean }) => (
  <button type="button" onClick={onClick} disabled={disabled} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-fill font-semibold active:bg-fill2 disabled:opacity-40"><span className="text-[20px]">{icon}</span>{children}</button>
);
/** A card's balance in words: owed, or in credit after paying too much. */
const Owed = ({ balance }: { balance: number }) => <span className="tabular-nums">{balance > 0 ? `${formatINR(balance)} in credit` : balance === 0 ? 'Nothing owed' : `${formatINR(-balance)} owed`}</span>;
export function BigMoney({ value }: { value: number }) {
  const text = formatINR(value);
  return <div className="@container mt-1"><p className={`leading-[1.08] font-bold tracking-tight whitespace-nowrap ${value < 0 ? 'text-danger' : ''}`} style={{ fontSize: `min(2.9rem, ${(100 / (text.length * 0.63)).toFixed(1)}cqw)` }}>{text}</p></div>;
}

// ---------- one account, or cash ----------
const STEP = 60;
export function PlacePage({ place }: { place: Place }) {
  const { today, data } = useStore();
  const back = useBack();
  const { find } = useAccounts();
  const { name, all } = usePlaces();
  const [setting, setSetting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [flow, setFlow] = useState<Kind | Flow | null>(null);
  const [shown, setShown] = useState(STEP);
  const account = find(place);
  const gone = place !== CASH && (!account || account.archived);
  useEffect(() => { if (gone) back.go(); }, [gone]);
  if (gone) return null;
  const title = name(place);
  const card = isCard(account);
  const balance = balanceOf(place, data);
  const activity = activityOf(place, data);
  const days = new Map<string, Activity[]>();
  for (const a of activity.slice(0, shown)) days.set(a.date, [...(days.get(a.date) ?? []), a]);

  return (
    <Page title={title} back={back} trailing={account ? <GlassTextButton onClick={() => setEditing(true)}>Edit</GlassTextButton> : undefined}>
      <section className="mb-7 rounded-[28px] bg-cell p-5">
        {balance === null ? (
          <>
            <h2 className="text-section font-bold">{card ? `How much do you owe on ${title}?` : `How much is in ${place === CASH ? 'your wallet' : title}?`}</h2>
            <p className="mt-1 mb-4 text-sub text-second">{card ? 'Enter what is due on it right now. Using the card raises this, and paying its bill lowers it.' : 'Enter what it holds right now. Kharchly keeps count from there.'}</p>
            <BigButton onClick={() => setSetting(true)}>{card ? 'Set What You Owe' : 'Set Balance'}</BigButton>
          </>
        ) : card ? (
          <>
            <h2 className="text-sub text-second">{balance > 0 ? 'In credit' : 'You owe'}</h2>
            <BigMoney value={Math.abs(balance)} />
            <div className="mt-4 flex gap-2">
              <FlowButton icon={<IoSwapHorizontal aria-hidden />} disabled={all.length < 2} onClick={() => setFlow('move')}>Pay Bill</FlowButton>
              <FlowButton icon={<IoArrowDown aria-hidden />} onClick={() => setFlow('in')}>Refund</FlowButton>
            </div>
            <button type="button" onClick={() => setSetting(true)} className="-mb-2 mt-1 min-h-11 w-full font-medium text-tint active:opacity-40">Correct the Amount</button>
          </>
        ) : (
          <>
            <h2 className="text-sub text-second">Balance</h2>
            <BigMoney value={balance} />
            {balance < 0 && <p className="mt-1.5 text-sub text-second">Below zero. If that isn't right, correct the balance.</p>}
            <div className="mt-4 flex gap-2">
              <FlowButton icon={<IoArrowDown aria-hidden />} onClick={() => setFlow('in')}>Money In</FlowButton>
              <FlowButton icon={<IoSwapHorizontal aria-hidden />} disabled={all.length < 2} onClick={() => setFlow('move')}>Move</FlowButton>
            </div>
            <button type="button" onClick={() => setSetting(true)} className="-mb-2 mt-1 min-h-11 w-full font-medium text-tint active:opacity-40">Correct the Balance</button>
          </>
        )}
      </section>
      {[...days].map(([date, items]) => (
        <section key={date} className="mb-5">
          <h2 className="px-4 pb-1.5 text-sub font-semibold text-second">{dayLabel(date, today)}</h2>
          <div className="overflow-hidden rounded-[24px] bg-cell">
            {items.map((a) => a.kind === 'expense' ? <EntryRow key={a.entry.id} entry={a.entry} full />
              : a.kind === 'flow' ? <FlowRow key={a.flow.id} flow={a.flow} place={place} onOpen={() => setFlow(a.flow)} />
              : <Row key="set" icon={<PlaceIcon place={place} />} title={card ? 'Amount owed entered' : 'Balance entered'} subtitle={activity.at(-1) === a ? undefined : 'Anything earlier is already included'} value={<span className="text-right tabular-nums"><span className="block">{formatINR(card ? -a.opening.amount : a.opening.amount)}</span><span className="block text-sub text-second">{a.opening.time}</span></span>} />)}
          </div>
        </section>
      ))}
      {activity.length > shown && <button type="button" onClick={() => setShown(shown + STEP)} className="mb-5 min-h-11 w-full font-medium text-tint active:opacity-40">Show More</button>}
      {activity.length === 0 && <Empty icon="receipt" title="Nothing here yet">Expenses paid from {place === CASH ? 'cash' : 'this account'}, and money that comes in, will show up here.</Empty>}
      {balance !== null && (
        <Group><Row danger title="Stop Keeping Count" onClick={async () => {
          if (await askConfirm({ title: 'Stop keeping count?', message: `${title} won't show a balance. Its expenses and money in stay.`, confirm: 'Stop', danger: true })) void setBalance(place, null);
        }} /></Group>
      )}
      {setting && (
        <AmountSheet title={card ? 'Amount Owed' : balance === null ? 'Set Balance' : 'Correct Balance'} start={Math.max(0, (card ? -1 : 1) * (balance ?? 0))} allowZero onClose={() => setSetting(false)}
          hint={card ? `What you owe on ${title} right now.` : place === CASH ? 'The cash you have right now.' : `What ${title} holds right now.`} action={(amount) => `Set to ${formatINR(amount)}`} save={(amount) => void setBalance(place, card ? -amount : amount)} />
      )}
      {flow && (typeof flow === 'string' ? <FlowSheet kind={flow} place={place} onClose={() => setFlow(null)} /> : <FlowSheet kind={flow.personId ? 'back' : flow.from === null ? 'in' : 'move'} flow={flow} onClose={() => setFlow(null)} />)}
      {editing && account && <AccountSheet account={account} onClose={() => setEditing(false)} />}
    </Page>
  );
}

export function FlowRow({ flow, place, onOpen }: { flow: Flow; place: Place; onOpen: () => void }) {
  const { name } = usePlaces();
  const { people } = useStore().data;
  const into = flow.to === place;
  const what = flow.personId ? `${people.find((p) => p.id === flow.personId)?.name ?? 'A friend'} paid back` : flow.from === null ? 'Money in' : into ? `From ${name(flow.from)}` : `To ${name(flow.to)}`;
  return (
    <SwipeRow onOpen={onOpen} onDelete={() => void deleteFlow(flow)}>
      <span className="flex size-[38px] shrink-0 items-center justify-center rounded-full bg-fill text-[19px]">{flow.from === null ? <IoArrowDown aria-hidden /> : <IoSwapHorizontal aria-hidden />}</span>
      <span className="min-w-0 flex-1"><span className="block truncate">{flow.note || what}</span>{flow.note && <span className="block truncate text-sub text-second">{what}</span>}</span>
      <span className="shrink-0 text-right tabular-nums"><span className={`block ${into ? 'font-semibold' : ''}`}>{into ? '+' : ''}{formatINR(into ? flow.amount : -flow.amount)}</span>{flow.time && <span className="block text-sub text-second">{flow.time}</span>}</span>
    </SwipeRow>
  );
}

// ---------- money in, moving money, and friends paying back ----------
export function FlowSheet({ kind, flow, place, person, onClose }: { kind: Kind; flow?: Flow; place?: Place; person?: Person; onClose: () => void }) {
  const { data } = useStore();
  const { find } = useAccounts();
  const who = person ?? data.people.find((p) => p.id === flow?.personId);
  const title = kind === 'back' ? 'Paid Back' : kind === 'in' ? (isCard(find(place ?? null)) ? 'Refund' : 'Money In') : isCard(find(place ?? null)) ? 'Pay Card Bill' : 'Move Money';
  return (
    <Sheet tall title={title} onClose={onClose} trailing={flow ? <DeleteFlow flow={flow} /> : undefined}>
      <FlowForm kind={kind} flow={flow} place={place} person={kind === 'back' ? who : undefined} />
    </Sheet>
  );
}
function DeleteFlow({ flow }: { flow: Flow }) {
  const close = useCloseSheet();
  return <RoundButton danger label="Delete" onClick={() => { close(); void deleteFlow(flow); }}><IoTrashOutline aria-hidden /></RoundButton>;
}
function FlowForm({ kind, flow, place, person }: { kind: Kind; flow: Flow | undefined; place: Place | undefined; person: Person | undefined }) {
  const close = useCloseSheet();
  const { today, data } = useStore();
  const { all, name } = usePlaces();
  const bank = all.find((p) => !p.card)!.id; // the first bank account, or cash
  const most = person ? owedBy(person.id) + (flow?.amount ?? 0) : Infinity;
  const { raw, untouched, press, clear, amount } = useAmount(flow?.amount ?? (person ? most : 0));
  const [note, setNote] = useState(flow?.note ?? '');
  const [when, setWhen] = useState(() => (flow ? { date: flow.date, time: flow.time } : { date: today, time: clockTime() as string | null }));
  const toCard = isCard(data.accounts.find((a) => a.id === place));
  // A move starts as a cash withdrawal from the bank, the usual one. From a card's page it starts as paying its bill.
  const [from, setFrom] = useState<Place>(flow?.from ?? (kind === 'move' && place && !toCard ? place : bank));
  const [to, setTo] = useState<Place>(flow?.to ?? (kind !== 'move' || toCard ? place ?? bank : place === CASH ? bank : CASH));
  const same = kind === 'move' && from === to;
  const ready = amount > 0 && !same && amount <= most;
  // Picking the same place on both sides swaps them.
  const pickFrom = (p: Place) => { if (p === to) setTo(from); setFrom(p); };
  const pickTo = (p: Place) => { if (kind === 'move' && p === from) setFrom(to); setTo(p); };
  const save = () => {
    if (!ready) return;
    void saveFlow({ amount, from: kind === 'move' ? from : null, to, note: note.trim(), personId: person?.id ?? null, ...when }, flow ?? null);
    if (person) toast(amount === most ? `${person.name} is all settled up` : `${person.name} still owes ${formatINR(most - amount)}`);
    else if (!flow) toast(kind === 'in' ? `Added ${formatINR(amount)} to ${name(to)}` : `Moved ${formatINR(amount)} to ${name(to)}`);
    close();
  };
  const inside = useTypedKeys(press, save);
  return (
    <div ref={inside} className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain px-4 pb-[max(12px,calc(env(safe-area-inset-bottom)-6px))]">
      <div className="flex min-h-[68px] max-h-[132px] flex-1 items-center justify-center"><AmountDisplay raw={raw} untouched={untouched} /></div>
      <div className="flex items-center gap-2">
        <input type="text" value={note} onChange={(e: any) => setNote(e.target.value)} placeholder={kind === 'in' && !toCard ? 'Salary, pocket money…' : 'Add a note'} aria-label="Note" maxLength={80} enterKeyHint="done" autoComplete="off"
          onKeyDown={(e: any) => { if (e.key === 'Enter') e.target.blur(); }}
          className="h-11 min-w-0 flex-1 rounded-full bg-fill px-4 text-body outline-none focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-tint" />
        <WhenPill date={when.date} time={when.time} onChange={(date, time) => setWhen({ date, time })} />
      </div>
      <div className="mt-2">
        {kind === 'move' && <PlacePicker label="From" value={from} places={all} onChange={pickFrom} />}
        <PlacePicker label={kind === 'move' ? 'To' : 'Into'} value={to} places={kind === 'move' || toCard ? all : all.filter((p) => !p.card || p.id === to)} onChange={pickTo} />
      </div>
      <AmountPad press={press} clear={clear} className="mt-auto max-h-[270px] min-h-[188px] flex-[3]" />
      <div className="pt-1.5">
        <BigButton disabled={!ready} onClick={save}>{amount === 0 ? 'Enter an amount' : amount > most ? `${person!.name} owes ${formatINR(most)}` : flow || person ? `Save ${formatINR(amount)}` : kind === 'in' ? `Add ${formatINR(amount)}` : `Move ${formatINR(amount)}`}</BigButton>
      </div>
    </div>
  );
}
