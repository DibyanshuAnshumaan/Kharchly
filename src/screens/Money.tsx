import { useEffect, useState } from 'react';
import { IoArrowDown, IoArrowUp, IoSwapHorizontal, IoTrashOutline } from 'react-icons/io5';
import { activityOf, balanceOf, type Activity } from '../lib/balance.ts';
import { cardStatus, usedText, type CardStatus } from '../lib/cards.ts';
import { clockTime, dayLabel, diffDays, shortDate, timeText } from '../lib/dates.ts';
import { atOf, useAccounts } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { tabs } from '../lib/people.ts';
import { deleteFlow, putOnCard, saveFlow, setBalance, standingWith, useStore } from '../lib/store.ts';
import { CASH, FACES, isCard, KINDS, type Account, type Flow, type Person, type Place } from '../lib/types.ts';
import { AmountDisplay, AmountPad, Fields, Keys, PAD_FORM, useAmount, useTypedKeys } from '../ui/AmountPad.tsx';
import { EntryRow } from '../ui/EntryRow.tsx';
import { BigAmount } from '../ui/Figures.tsx';
import { AddMore, BigButton, Empty, Group, Row, StateLabel, Well } from '../ui/List.tsx';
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
import { TripsSection } from './Trips.tsx';

type Kind = 'in' | 'move' | 'back' | 'repay';
export const usePlaces = () => {
  const { active, find } = useAccounts();
  return { all: [...active.map((a) => ({ id: a.id, name: a.name, card: isCard(a), kind: KINDS.find((k) => k.id === a.kind)?.label })), { id: CASH, name: 'Cash', card: false, kind: undefined }], name: (p: Place | null) => (p === CASH ? 'Cash' : find(p)?.name ?? 'Removed account') };
};
export const PlaceIcon = ({ place }: { place: Place }) => { const { find } = useAccounts(); const card = isCard(find(place)); return <Well at={place === CASH ? atOf.aqua : card ? atOf.magenta : atOf.violet}><Glyph name={place === CASH ? 'cash' : card ? 'card' : 'bank'} /></Well>; };
const pageOf = (place: Place) => `place-${encodeURIComponent(place)}`;
const useBalances = () => { const { data } = useStore(); return usePlaces().all.map((p) => ({ ...p, balance: balanceOf(p.id, data) })); };

export function Money() {
  const { data } = useStore();
  const { push } = useUI();
  const [flow, setFlow] = useState<Kind | null>(null);
  const rows = useBalances();
  const banks = rows.filter((r) => !r.card), cards = rows.filter((r) => r.card);
  const known = banks.filter((r) => r.balance !== null);
  const sum = known.reduce((n, r) => n + (r.balance ?? 0), 0);
  const owed = cards.reduce((n, r) => n - (r.balance ?? 0), 0);
  const cash = rows.find((r) => r.id === CASH)!.balance;
  const accounts = banks.filter((r) => r.id !== CASH), counted = accounts.filter((r) => r.balance !== null);
  const all = tabs(data), friends = data.people.filter((p) => !p.archived);
  const net = friends.reduce((n, p) => n + (all.get(p.id)?.net ?? 0), 0);
  const open = friends.filter((p) => all.get(p.id)?.net).length;
  const both = friends.some((p) => (all.get(p.id)?.net ?? 0) > 0) && friends.some((p) => (all.get(p.id)?.net ?? 0) < 0) ? ' overall' : '';
  const many = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
  return (
    <Page wide title="Money">
      <section className="mb-5 px-1">
        {known.length > 0 ? (
          <>
            <h2 className="text-sub font-medium text-second">You have</h2>
            <BigAmount value={sum} danger={sum < 0} size={3.3} />
            {owed > 0 && <p className="mt-1.5 text-sub text-second">{formatINR(owed)} owed on {cards.length === 1 ? cards[0]!.name : 'credit cards'}</p>}
          </>
        ) : (
          <>
            <h2 className="text-section font-bold tracking-[-0.02em]">See what's in each account</h2>
            <p className="mt-1 text-sub text-second">Open Bank Accounts or Cash and enter what it holds today. Expenses lower it, and money you receive raises it.</p>
          </>
        )}
        <div className="mt-4 flex gap-2.5 wide:max-w-[420px]">
          <FlowButton icon={<IoArrowDown aria-hidden />} onClick={() => setFlow('in')}>Money In</FlowButton>
          <FlowButton icon={<IoSwapHorizontal aria-hidden />} disabled={rows.length < 2} onClick={() => setFlow('move')}>Move</FlowButton>
        </div>
      </section>
      <div className="mb-7 grid grid-cols-2 gap-3 wide:grid-cols-4">
        <Tile icon="bank" at={atOf.violet} title="Bank Accounts" detail={accounts.length ? many(accounts.length, 'account') : 'Add one'} amount={counted.length ? counted.reduce((n, r) => n + r.balance!, 0) : null} onClick={() => push('banks')} />
        <Tile icon="card" at={atOf.magenta} title="Credit Cards" detail={!cards.length ? 'Add a card' : owed > 0 ? `${many(cards.length, 'card')}, owed` : many(cards.length, 'card')} amount={cards.some((c) => c.balance !== null) ? Math.max(0, owed) : null} minus onClick={() => push('cards')} />
        <Tile icon="cash" at={atOf.aqua} title="Cash" detail={cash === null ? 'Not set' : 'In your wallet'} amount={cash} onClick={() => push(pageOf(CASH))} />
        <Tile icon="people" at={atOf.blue} title="Friends" detail={net > 0 ? `Owed to you${both}` : net < 0 ? `You owe${both}` : open ? 'It evens out' : friends.length ? 'Settled up' : 'Split a bill'} amount={open ? Math.abs(net) : null} minus={net < 0} onClick={() => push('friends')} />
      </div>
      <TripsSection />
      <GoalsSection />
      {flow && <FlowSheet kind={flow} onClose={() => setFlow(null)} />}
    </Page>
  );
}

function Tile({ icon, at, title, detail, amount, minus, onClick }: { icon: string; at: string; title: string; detail: string; amount: number | null; /** Money that is owed. */ minus?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={[title, amount === null ? '' : formatINR(amount), detail].filter(Boolean).join(', ')} className="card flex min-w-0 flex-col gap-4 rounded-[26px] p-4 text-left active:opacity-70">
      <span className={`text-[23px] ${at} text-(--at)`}><Glyph name={icon} /></span>
      <span className="w-full"><span className="block truncate text-sub text-second">{title}</span><span className={`block truncate ${amount === null ? 'text-second' : 'text-section font-semibold tracking-[-0.03em] tabular-nums'}`}>{amount === null ? detail : formatINR(minus ? -amount : amount)}</span></span>
    </button>
  );
}

const FlowButton = ({ icon, children, onClick, disabled }: { icon: any; children: any; onClick: () => void; disabled?: boolean }) => (
  <button type="button" onClick={onClick} disabled={disabled} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-fill font-medium active:bg-fill2 disabled:opacity-40"><span className="text-[19px]">{icon}</span>{children}</button>
);

// ---------- the lists behind the tiles ----------
export function BanksPage() {
  const { push } = useUI();
  const [adding, setAdding] = useState(false);
  const rows = useBalances().filter((r) => !r.card && r.id !== CASH);
  return (
    <Page title="Bank Accounts" back={useBack()}>
      <Group footer="An expense with no account chosen doesn't change any balance.">
        {rows.map((r) => (
          <Row key={r.id} icon={<PlaceIcon place={r.id} />} title={r.name} subtitle={r.kind} onClick={() => push(pageOf(r.id))} chevron
            value={r.balance === null ? <span className="text-second">Not set</span> : <span className={`font-semibold tabular-nums ${r.balance < 0 ? 'text-danger' : ''}`}>{formatINR(r.balance)}</span>} />
        ))}
        <AddRow label="Add Account" onClick={() => setAdding(true)} />
      </Group>
      {adding && <AccountSheet onClose={() => setAdding(false)} />}
    </Page>
  );
}

export function CardsPage() {
  const { push } = useUI();
  const { data } = useStore();
  const [adding, setAdding] = useState(false);
  const cards = data.accounts.filter((a) => isCard(a) && !a.archived).sort((a, b) => a.order - b.order);
  return (
    <Page title="Credit Cards" back={useBack()}>
      {cards.map((a, i) => <button key={a.id} type="button" onClick={() => push(pageOf(a.id))} className="mb-4 block w-full rounded-[28px] text-left active:opacity-70"><CardFace account={a} at={i} /></button>)}
      {cards.length === 1 && <LooseExpenses account={cards[0]!} />}
      {cards.length
        ? <Group><AddRow label="Add Credit Card" onClick={() => setAdding(true)} /></Group>
        : <Empty icon="card" title="Keep an eye on your card"><p className="mb-6">Add a credit card with its limit, statement day and due day. Kharchly shows how much of the limit is used, and what to pay by when.</p><BigButton onClick={() => setAdding(true)}>Add Credit Card</BigButton></Empty>}
      {adding && <AccountSheet kind="credit" onClose={() => setAdding(false)} />}
    </Page>
  );
}

/** The card itself: its name, what is owed, how much of the limit that is, and when to pay. */
function CardFace({ account, at }: { account: Account; at?: number }) {
  const { today, data } = useStore();
  const place = at ?? data.accounts.filter((a) => isCard(a) && !a.archived).sort((a, b) => a.order - b.order).indexOf(account);
  const { owed, limit, used, bill } = cardStatus(account, data, today);
  return (
    <span className={`relative flex min-h-[176px] flex-col justify-between gap-5 overflow-hidden rounded-[26px] p-5 text-white face face-${account.card?.look ?? FACES[Math.max(0, place) % 3]!.id}`}>
      <span className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate font-medium">{account.name}</span>{bill && <span className="shrink-0 text-sub text-white/75">{bill.state === 'paid' ? 'Paid' : bill.state === 'overdue' ? 'Overdue' : bill.state === 'today' ? 'Due today' : `Due ${shortDate(bill.due, bill.due)}`}</span>}</span>
      <span className="block">
        <span className="block text-foot text-white/75">{owed < 0 ? 'In credit' : 'You owe'}</span>
        <span className="block text-[32px] leading-[1.15] font-semibold tracking-[-0.04em] tabular-nums">{formatINR(Math.abs(owed))}</span>
        {limit !== null && used !== null && (
          <>
            <span aria-hidden className="mt-3 block h-1 overflow-hidden rounded-full bg-white/20"><span className={`block h-full rounded-full ${used >= 0.9 ? 'bg-[#ffb4a8]' : 'bg-white'}`} style={{ width: `${Math.min(100, used * 100)}%`, minWidth: used > 0 ? 5 : 0 }} /></span>
            <span className="mt-2 block text-foot text-white/75 tabular-nums">{usedText(used)} of {formatINR(limit)} used</span>
          </>
        )}
      </span>
    </span>
  );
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
  const status = card ? cardStatus(account!, data, today) : null;
  const activity = activityOf(place, data);
  const days = new Map<string, Activity[]>();
  for (const a of activity.slice(0, shown)) days.set(a.date, [...(days.get(a.date) ?? []), a]);

  return (
    <Page title={title} back={back} trailing={account ? <GlassTextButton onClick={() => setEditing(true)}>Edit</GlassTextButton> : undefined}>
      {card && <div className="mb-4"><CardFace account={account!} /></div>}
      <section className={`mb-7 ${card ? '' : 'px-1'}`}>
        {balance === null ? (
          <>
            <h2 className="text-section font-bold tracking-[-0.02em]">How much is in {place === CASH ? 'your wallet' : title}?</h2>
            <p className="mt-1 mb-4 text-sub text-second">Enter what it holds right now. Kharchly keeps count from there.</p>
            <BigButton onClick={() => setSetting(true)}>Set Balance</BigButton>
          </>
        ) : (
          <>
            {!card && <><h2 className="text-sub font-medium text-second">Balance</h2><BigAmount value={balance} danger={balance < 0} size={3.3} /></>}
            {!card && balance < 0 && <p className="mt-1.5 text-sub text-second">Below zero. If that isn't right, correct the balance.</p>}
            <div className={`flex gap-2.5 ${card ? '' : 'mt-4'}`}>
              {card ? <FlowButton icon={<IoSwapHorizontal aria-hidden />} disabled={all.length < 2} onClick={() => setFlow('move')}>Pay Bill</FlowButton> : <FlowButton icon={<IoArrowDown aria-hidden />} onClick={() => setFlow('in')}>Money In</FlowButton>}
              {card ? <FlowButton icon={<IoArrowDown aria-hidden />} onClick={() => setFlow('in')}>Refund</FlowButton> : <FlowButton icon={<IoSwapHorizontal aria-hidden />} disabled={all.length < 2} onClick={() => setFlow('move')}>Move</FlowButton>}
            </div>
            <button type="button" onClick={() => setSetting(true)} className="mt-1 min-h-11 w-full font-medium text-tint active:opacity-40">{card ? 'Correct the Amount' : 'Correct the Balance'}</button>
          </>
        )}
      </section>
      {account && card && <LooseExpenses account={account} />}
      {status && <CardDetails account={account!} status={status} today={today} onEdit={() => setEditing(true)} />}
      {[...days].map(([date, items]) => (
        <section key={date} className="day mb-5" style={{ containIntrinsicBlockSize: `auto ${items.length * 60 + 26}px` }}>
          <h2 className="px-4 pb-1.5 text-sub font-semibold text-second">{dayLabel(date, today)}</h2>
          <div className="card overflow-hidden rounded-[26px]">
            {items.map((a) => a.kind === 'expense' ? <EntryRow key={a.entry.id} entry={a.entry} data={data} full />
              : a.kind === 'flow' ? <FlowRow key={a.flow.id} flow={a.flow} place={place} onOpen={() => setFlow(a.flow)} />
              : <Row key="set" icon={<PlaceIcon place={place} />} title={card ? 'Amount owed entered' : 'Balance entered'} subtitle={activity.at(-1) === a ? undefined : 'Anything earlier is already included'} value={<span className="text-right tabular-nums"><span className="block">{formatINR(card ? -a.opening.amount : a.opening.amount)}</span><span className="block text-sub text-second">{timeText(a.opening.time)}</span></span>} />)}
          </div>
        </section>
      ))}
      {activity.length > shown && <AddMore onClick={() => setShown(shown + STEP)} />}
      {activity.length === 0 && <Empty icon="receipt" title="Nothing here yet">Expenses paid from {place === CASH ? 'cash' : 'this account'}, and money that comes in, will show up here.</Empty>}
      {balance !== null && !card && (
        <Group><Row danger title="Stop Keeping Count" onClick={async () => {
          if (await askConfirm({ title: 'Stop keeping count?', message: `${title} won't show a balance. Its expenses and money in stay.`, confirm: 'Stop', danger: true })) void setBalance(place, null);
        }} /></Group>
      )}
      {setting && (
        <AmountSheet title={card ? 'Amount Owed' : balance === null ? 'Set Balance' : 'Correct Balance'} start={Math.max(0, (card ? -1 : 1) * (balance ?? 0))} allowZero onClose={() => setSetting(false)}
          hint={card ? `What you owe on ${title} right now.` : place === CASH ? 'The cash you have right now.' : `What ${title} holds right now.`} action={(amount) => `Set to ${formatINR(amount)}`} save={(amount) => void setBalance(place, card ? -amount : amount)} />
      )}
      {flow && (typeof flow === 'string' ? <FlowSheet kind={flow} place={place} onClose={() => setFlow(null)} /> : <FlowSheet kind={kindOf(flow)} flow={flow} onClose={() => setFlow(null)} />)}
      {editing && account && <AccountSheet account={account} onClose={() => setEditing(false)} />}
    </Page>
  );
}

/** Expenses paid by credit card with no card chosen can't raise what is owed on one. This puts them where they belong. */
function LooseExpenses({ account }: { account: Account }) {
  const { entries } = useStore().data;
  const loose = entries.filter((e) => e.mode === 'credit' && e.accountId === null && !e.paidBy);
  if (!loose.length) return null;
  const n = loose.length, sum = formatINR(loose.reduce((t, e) => t + e.amount, 0));
  return <Group footer={`${n === 1 ? 'This was' : 'These were'} paid by credit card, but no card was chosen.`}><Row tint title={`Add ${n} ${n === 1 ? 'expense' : 'expenses'} to ${account.name}`} value={<span className="text-second tabular-nums">{sum}</span>} onClick={() => void putOnCard(loose, account)} /></Group>;
}

function CardDetails({ account, status: { limit, free, statement, bill }, today, onEdit }: { account: Account; status: CardStatus; today: string; onEdit: () => void }) {
  if (limit === null && !statement && !bill) {
    return <Group footer="Kharchly then shows how much of the limit is used, and what to pay by when."><AddRow label="Add Limit and Due Dates" onClick={onEdit} /></Group>;
  }
  const days = (d: string) => { const n = diffDays(today, d); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 1 ? `in ${n} days` : `${-n} ${n === -1 ? 'day' : 'days'} ago`; };
  return (
    <Group footer={bill && bill.left === null && bill.state !== 'paid' ? `Kharchly works out the amount from the first statement after you set what you owe on ${account.name}.` : undefined}>
      {bill && (bill.state === 'paid'
        ? <Row title="Bill" value={<StateLabel state="paid" />} subtitle={bill.billed ? `${formatINR(bill.billed)} was due ${shortDate(bill.due, today)}` : 'Nothing to pay'} />
        : <Row title={bill.left === null ? 'Next bill' : 'To pay'} subtitle={<span className={bill.state === 'overdue' ? 'text-danger' : bill.state === 'today' ? 'text-warn' : ''}>{`${bill.state === 'overdue' ? 'Was due' : 'Due'} ${shortDate(bill.due, today)}, ${days(bill.due)}`}</span>} value={bill.left === null ? undefined : <span className="font-semibold tabular-nums">{formatINR(bill.left)}</span>} />)}
      {statement && <Row title="Next statement" subtitle={days(statement).replace(/^./, (c) => c.toUpperCase())} value={<span className="text-second">{shortDate(statement, today)}</span>} />}
      {free !== null && <Row title="Still free" value={<span className={`tabular-nums ${free < 0 ? 'text-danger' : 'text-second'}`}>{formatINR(free)}</span>} />}
    </Group>
  );
}

export const kindOf = (f: Flow): Kind => (f.to === null ? 'repay' : f.personId ? 'back' : f.from === null ? 'in' : 'move');
export function FlowRow({ flow, place, onOpen }: { flow: Flow; place: Place; onOpen: () => void }) {
  const { name } = usePlaces();
  const { people } = useStore().data;
  const into = flow.to === place;
  const friend = people.find((p) => p.id === flow.personId)?.name ?? 'a friend';
  const what = flow.to === null ? `Paid back ${friend}` : flow.personId ? `${friend === 'a friend' ? 'A friend' : friend} paid back` : flow.from === null ? 'Money in' : into ? `From ${name(flow.from)}` : `To ${name(flow.to)}`;
  return (
    <SwipeRow onOpen={onOpen} onDelete={() => void deleteFlow(flow)}>
      <Well at={into ? '[--at:var(--good)]' : undefined}>{flow.to === null ? <IoArrowUp aria-hidden /> : flow.from === null ? <IoArrowDown aria-hidden /> : <IoSwapHorizontal aria-hidden />}</Well>
      <span className="min-w-0 flex-1"><span className="block truncate">{flow.note || what}</span>{flow.note && <span className="block truncate text-sub text-second">{what}</span>}</span>
      <span className="shrink-0 text-right tabular-nums"><span className={`block ${into ? 'text-good' : ''}`}>{into ? '+' : ''}{formatINR(into ? flow.amount : -flow.amount)}</span>{flow.time && <span className="block text-sub text-second">{timeText(flow.time)}</span>}</span>
    </SwipeRow>
  );
}

// ---------- money in, moving money, and settling up with friends ----------
export function FlowSheet({ kind, flow, place, person, onClose }: { kind: Kind; flow?: Flow; place?: Place; person?: Person; onClose: () => void }) {
  const { data } = useStore();
  const { find } = useAccounts();
  const who = person ?? data.people.find((p) => p.id === flow?.personId);
  const title = kind === 'back' ? 'Got Money Back' : kind === 'repay' ? 'Pay Back' : kind === 'in' ? (isCard(find(place ?? null)) ? 'Refund' : 'Money In') : isCard(find(place ?? null)) ? 'Pay Card Bill' : 'Move Money';
  return (
    <Sheet tall title={title} onClose={onClose} trailing={flow ? <DeleteFlow flow={flow} /> : undefined}>
      <FlowForm kind={kind} flow={flow} place={place} person={kind === 'back' || kind === 'repay' ? who : undefined} />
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
  const back = kind === 'back', repay = kind === 'repay';
  // Never more than what is owed, though an amount saved earlier can always stay as it is.
  const owed = person ? Math.max(0, (repay ? -1 : 1) * standingWith(person.id) + (flow?.amount ?? 0)) : 0;
  const most = person ? Math.max(owed, flow?.amount ?? 0) : Infinity;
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
  const pickFrom = (p: Place) => { if (kind === 'move' && p === to) setTo(from); setFrom(p); };
  const pickTo = (p: Place) => { if (kind === 'move' && p === from) setFrom(to); setTo(p); };
  const save = () => {
    if (!ready) return;
    void saveFlow({ amount, from: kind === 'move' || repay ? from : null, to: repay ? null : to, note: note.trim(), personId: person?.id ?? null, ...when }, flow ?? null);
    if (person) toast(amount >= owed ? `You and ${person.name} are settled up` : back ? `${person.name} still owes you ${formatINR(owed - amount)}` : `You still owe ${person.name} ${formatINR(owed - amount)}`);
    else if (!flow) toast(kind === 'in' ? `Added ${formatINR(amount)} to ${name(to)}` : `Moved ${formatINR(amount)} to ${name(to)}`);
    close();
  };
  const inside = useTypedKeys(press, save);
  return (
    <div ref={inside} className={`flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain px-4 pb-[max(12px,calc(env(safe-area-inset-bottom)-6px))] ${PAD_FORM}`}>
      <Fields>
      <div className="flex min-h-[68px] tiny:min-h-[48px] max-h-[132px] flex-1 items-center justify-center"><AmountDisplay raw={raw} untouched={untouched} /></div>
      <div className="flex items-center gap-2">
        <input type="text" value={note} onChange={(e: any) => setNote(e.target.value)} placeholder={kind === 'in' && !toCard ? 'Salary, pocket money…' : 'Add a note'} aria-label="Note" maxLength={80} enterKeyHint="done" autoComplete="off"
          onKeyDown={(e: any) => { if (e.key === 'Enter') e.target.blur(); }}
          className="bg-fill h-11 min-w-0 flex-1 rounded-full px-4 text-body outline-none focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-tint" />
        <WhenPill date={when.date} time={when.time} onChange={(date, time) => setWhen({ date, time })} />
      </div>
      <div className="mt-2">
        {(kind === 'move' || repay) && <PlacePicker label="From" value={from} places={all} onChange={pickFrom} />}
        {!repay && <PlacePicker label={kind === 'move' ? 'To' : 'Into'} value={to} places={kind === 'move' || toCard ? all : all.filter((p) => !p.card || p.id === to)} onChange={pickTo} />}
      </div>
      </Fields><Keys>
      <AmountPad press={press} clear={clear} className="mt-auto max-h-[270px] min-h-[188px] flex-[3] side:mt-0" />
      <div className="sticky bottom-0 bg-bg pt-1.5">
        <BigButton disabled={!ready} onClick={save}>{amount === 0 ? 'Enter an amount' : amount > most ? (repay ? `You owe ${formatINR(most)}` : `${person!.name} owes ${formatINR(most)}`) : flow || person ? `Save ${formatINR(amount)}` : kind === 'in' ? `Add ${formatINR(amount)}` : `Move ${formatINR(amount)}`}</BigButton>
      </div>
      </Keys>
    </div>
  );
}
