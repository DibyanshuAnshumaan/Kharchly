import { memo, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { IoTrashOutline } from 'react-icons/io5';
import { nextOpen, pay as payBill, statusOf, suggest, targetOf, words, type Match } from '../lib/bills.ts';
import { clockTime, nearDate, todayISO, type ISODate } from '../lib/dates.ts';
import { useCategories } from '../lib/look.ts';
import { formatINR, type Paise } from '../lib/money.ts';
import { sharesFor, splitOf } from '../lib/people.ts';
import { isFresh, useReceipts, type Change, type Fresh, type Picture } from '../lib/receipts.ts';
import { formatForeign, toRupees, tripOn, tripsNear } from '../lib/trips.ts';
import { repeatLabel } from '../lib/recurring.ts';
import { recall, type Memory } from '../lib/remember.ts';
import { deleteEntry, getState, saveExpense, usePick, type State } from '../lib/store.ts';
import { canPay, MODES, type Data, type Entry, type Mode, type Person, type Recurring } from '../lib/types.ts';
import { AmountDisplay, AmountPad, Fields, Keys, PAD_FORM, useAmount, useTypedKeys } from '../ui/AmountPad.tsx';
import { BigButton, StateLabel } from '../ui/List.tsx';
import { CategoryPicker, PaymentPicker, WhenPill } from '../ui/Pickers.tsx';
import { askChoice, DoneButton, RoundButton, Sheet, SheetBody, useCloseSheet } from '../ui/Sheet.tsx';
import { LinkSheet, targetText } from './Bills.tsx';
import { PictureButton, Pictures, PictureSheet } from './Receipts.tsx';
import { SplitSheet } from './Split.tsx';
import { TripPicker } from './Trips.tsx';

/** What a new expense starts with: the bill it pays, the friend who paid, a friend to split it with, its trip, or what another app shared. */
export interface Start { bill?: Recurring; paidBy?: string; withFriend?: string; tripId?: string; pictures?: Fresh[]; amount?: Paise }
const NONE: Start = {};
/** `openedAt` is the clock time it was opened, or empty while it's only made ready. */
export const ExpenseSheet = memo(({ entry, start = NONE, openedAt, onClose }: { entry?: Entry | undefined; start?: Start | undefined; openedAt: string | null; onClose: () => void }) => {
  // Its receipts: the ones it has, less what was taken off, and what was just added.
  const kept = useReceipts().get(entry?.id ?? '');
  const [change, setChange] = useState<Change>({ add: start.pictures ?? [], remove: [] });
  const [busy, setBusy] = useState(false), [looking, setLooking] = useState<string | null>(null);
  const list: Picture[] = [...(kept ?? []).filter((r) => !change.remove.includes(r.id)), ...change.add];
  const drop = (p: Picture) => setChange((c) => (isFresh(p) ? { ...c, add: c.add.filter((x) => x.id !== p.id) } : { ...c, remove: [...c.remove, p.id] }));
  return (
    <Sheet tall open={openedAt !== null} title={entry ? 'Edit Expense' : start.bill ? 'Log Payment' : 'New Expense'} onClose={onClose}
      trailing={<div className="flex gap-2"><PictureButton count={list.length} busy={busy} onBusy={setBusy} onAdd={(add) => setChange((c) => ({ ...c, add: [...c.add, ...add] }))} />{entry && <DeleteButton entry={entry} />}</div>}>
      <ExpenseForm entry={entry} start={start} opened={openedAt ?? clockTime()} change={change} busy={busy} pictures={list.length || busy ? <Pictures list={list} busy={busy} onOpen={setLooking} /> : null}
        pill={list.length ? <span className="hidden tiny:flex"><Tag on onClick={() => setLooking(list[0]!.id)}>{list.length === 1 ? '1 receipt' : `${list.length} receipts`}</Tag></span> : null} />
      {looking !== null && <PictureSheet list={list} first={looking} onRemove={drop} onClose={() => setLooking(null)} />}
    </Sheet>
  );
});
function DeleteButton({ entry }: { entry: Entry }) {
  const close = useCloseSheet();
  return <RoundButton danger label="Delete" onClick={() => { close(); void deleteEntry(entry); }}><IoTrashOutline aria-hidden /></RoundButton>;
}

function ExpenseForm({ entry, start: { bill, ...friends }, opened, change, busy, pictures, pill }: { entry: Entry | undefined; start: Start; opened: string; /** What was done to its receipts, and how they look. */ change: Change; busy: boolean; pictures: ReactNode; pill: ReactNode }) {
  const close = useCloseSheet();
  // Once it's saved the form is on its way out, and doesn't work anything out again.
  const done = useRef<State | null>(null);
  const { today, data } = usePick((s) => done.current ?? s);
  const { settings, accounts } = data;
  const from = entry ?? bill;
  const accountFor = (mode: Mode) => {
    const can = accounts.filter((a) => !a.archived && canPay(mode, a)).sort((a, b) => a.order - b.order);
    return mode === 'cash' ? null : can.find((a) => a.id === settings.lastAccount[mode])?.id ?? can[0]?.id ?? null;
  };
  const { raw, untouched, press, clear, put, amount: typed } = useAmount(entry?.foreign?.amount ?? from?.amount ?? friends.amount ?? 0);
  const [categoryId, setCategoryId] = useState(from?.categoryId ?? '');
  const [note, setNote] = useState(entry?.note ?? bill?.name ?? '');
  // Until the person picks a time, a new expense takes the moment it is saved, not the moment the sheet was opened.
  const [picked, setWhen] = useState<{ date: ISODate; time: string | null } | null>(entry ? { date: entry.date, time: entry.time } : null);
  const when = picked ?? { date: today, time: opened };
  // The trip it belongs to: the one that is on that day, until the person chooses.
  const { trips } = settings;
  const [tripPicked, setTrip] = useState<string | null | undefined>(entry ? entry.tripId ?? null : bill ? null : friends.tripId);
  const trip = tripPicked === undefined ? tripOn(trips, when.date) : trips.find((t) => t.id === tripPicked);
  const [choosingTrip, setChoosingTrip] = useState(false);
  const offersTrip = !!trip || tripsNear(trips, today).length > 0;
  // Paid in the trip's currency, or in rupees. An old expense keeps the rate it was saved with.
  const money = entry?.foreign ?? (trip?.code && trip.rate ? { code: trip.code, rate: trip.rate } : null);
  const [abroadPicked, setAbroad] = useState<boolean | undefined>(entry ? !!entry.foreign : bill || friends.amount ? false : undefined);
  const abroad = money !== null && (abroadPicked ?? true);
  const amount = abroad ? toRupees(typed, money.rate) : typed;
  const swap = () => { setAbroad(!abroad); if (untouched && money) put(abroad ? amount : Math.round(typed / money.rate)); };

  const [pay, setPay] = useState(() => (from ? { mode: from.mode, accountId: from.accountId }
    : { mode: settings.lastMode, accountId: accountFor(settings.lastMode) }));
  const choosePay = useCallback((mode: Mode, accountId: string | null) => setPay({ mode, accountId }), []);
  const [split, setSplit] = useState(() => (friends.withFriend ? { me: true, people: [{ id: friends.withFriend, fixed: null }] } : splitOf(entry?.amount ?? 0, entry?.shares ?? [])));
  const [paidBy, setPaidBy] = useState<string | null>(entry?.paidBy ?? friends.paidBy ?? null);
  const [newPeople, setNewPeople] = useState<Person[]>([]);
  const [splitting, setSplitting] = useState(false);
  const [paying, setPaying] = useState(false);
  const payText = [MODES.find((m) => m.id === pay.mode)!.label, pay.mode === 'cash' ? null : accounts.find((a) => a.id === pay.accountId)?.name].filter(Boolean).join(', ');
  const shares = split.people.length ? sharesFor(amount, split) : [];

  // Past expenses to add again with one tap. A name typed in full also brings its category along.
  const { active } = useCategories();
  const known = useMemo(() => { const ids = new Set(active.map((c) => c.id)); return (e: Entry) => ids.has(e.categoryId); }, [active]);
  const remembers = settings.remember && !entry && !bill && !paidBy && !split.people.length;
  const memories = useMemo(() => (remembers ? recall(data.entries, note, { date: when.date, time: when.time ?? clockTime() }, known) : []), [remembers, note, data.entries, known, when.date, when.time]);
  const any = useMemo(() => remembers && data.entries.some((e) => e.note && !e.recurringId), [remembers, data.entries]);
  const exact = note.trim() ? memories.find((m) => m.key === words(note)) : undefined;
  const category = categoryId || exact?.categoryId || '';
  const priceOf = (m: Memory) => (amount > 0 ? amount : m.amount);
  const ready = amount > 0 && category !== '' && shares !== null && !busy;

  // The recurring expense this pays. A new expense that looks like one is asked about when it's saved.
  const [choice, setChoice] = useState<string | null | undefined>(bill ? bill.id : entry ? entry.link?.ruleId ?? null : undefined);
  const [choosing, setChoosing] = useState(false);
  const rule = choice ? data.recurring.find((r) => r.id === choice) : undefined;
  const kept = entry?.link && entry.link.ruleId === rule?.id;
  const target = useMemo(() => (rule && !kept ? targetOf(rule, when.date, data.entries.filter((e) => e.id !== entry?.id)) : null), [rule, kept, when.date, data.entries]);
  const automatic = !!entry?.recurringId && !entry.link; // added by the app for its bill already
  const canLink = rule || (entry && !automatic && data.recurring.some((r) => !r.paused));

  const asking = useRef(false);
  const save = async (quick?: Memory) => {
    if (!(quick || ready) || !shares || asking.current) return;
    const { mode, accountId } = quick ?? pay;
    const account = quick && !accounts.some((a) => a.id === accountId && !a.archived) ? accountFor(mode) : accountId;
    const draft = { amount: quick ? priceOf(quick) : amount, categoryId: quick?.categoryId ?? category, note: quick?.note ?? note.trim(), mode, accountId: mode === 'cash' ? null : account, shares, paidBy, ...(picked ?? { date: todayISO(), time: clockTime() }),
      ...(trip ? { tripId: trip.id } : {}), ...(abroad && typed > 0 ? { foreign: { code: money.code, amount: typed, rate: money.rate } } : {}) };
    let ruleId = rule?.id ?? null;
    const match = choice === undefined ? suggest(draft, data) : null;
    if (match) {
      asking.current = true;
      const answer = await askAbout(match, when.date, today, data);
      asking.current = false;
      if (answer === null) return;
      if (answer === 'yes') ruleId = match.rule.id;
    }
    done.current = getState();
    void saveExpense(draft, entry ?? null, ruleId, newPeople.filter((p) => p.id === paidBy || shares.some((x) => x.personId === p.id)), !!quick, change);
    close();
  };
  const inside = useTypedKeys(press, () => void save());
  const nameOf = (id: string) => [...data.people, ...newPeople].find((x) => x.id === id)?.name ?? '';
  const names = split.people.map((p) => nameOf(p.id));
  const splitText = paidBy ? `${nameOf(paidBy)} paid${amount ? `, you owe ${formatINR(amount)}` : ''}` : !names.length ? 'Split' : shares === null || !amount ? `Split with ${names.length === 1 ? names[0] : names.length}` : `${names.length === 1 ? `${names[0]} owes` : `${names.length} friends owe`} ${formatINR(shares.reduce((n, x) => n + x.amount, 0))}`;

  return (
    <div ref={inside} className={`flex min-h-0 flex-1 flex-col justify-between gap-1 overflow-y-auto short:gap-0.5 overscroll-contain px-4 pb-[max(12px,calc(env(safe-area-inset-bottom)-6px))] ${PAD_FORM}`}>
      <Fields>
      <div className="flex min-h-[68px] flex-1 items-end justify-center short:min-h-[44px]"><AmountDisplay raw={raw} untouched={untouched} code={abroad ? money.code : undefined} /></div>
      <input type="text" value={note} onChange={(e: any) => setNote(e.target.value)} placeholder="What was it for?" aria-label="Note" maxLength={80} enterKeyHint="done" autoComplete="off"
        onKeyDown={(e: any) => { if (e.key === 'Enter') e.target.blur(); }}
        className="h-11 w-full shrink-0 rounded-full bg-transparent px-4 text-center text-body outline-none" />
      {pictures ?? (any && <div className={`shrink-0 ${note.trim() ? '' : 'tiny:hidden'}`}><Memories list={note.trim() ? memories : memories.slice(0, 3)} priceOf={priceOf} onPick={(m) => void save(m)} /></div>)}
      <div className="mt-3 shrink-0 short:mt-1"><CategoryPicker value={category} onChange={setCategoryId} /></div>
      <div className="no-bar -mx-4 mt-2 shrink-0 overflow-x-auto px-4 short:mt-0">
        <div className="mx-auto flex w-max gap-2">
          {trip && <Tag on label={`On the trip ${trip.name}. Change`} onClick={() => setChoosingTrip(true)}>{trip.name}</Tag>}
          {money && <Tag on label={abroad ? `Paid in ${money.code}. Change to rupees` : `Paid in rupees. Change to ${money.code}`} onClick={swap}>{abroad ? money.code : '₹'}<span className="text-second"> / {abroad ? '₹' : money.code}</span></Tag>}
          <WhenPill small date={when.date} time={when.time} onChange={(date, time) => setWhen({ date, time })} />
          {!paidBy && <Tag on label={`Paid with ${payText}. Change`} onClick={() => setPaying(true)}>{payText}</Tag>}
          {pill}
          <Tag on={split.people.length > 0 || paidBy !== null} onClick={() => setSplitting(true)}>{splitText}</Tag>
          {!trip && offersTrip && <Tag on={false} label="Add to a trip" onClick={() => setChoosingTrip(true)}>Trip</Tag>}
          {canLink && <Tag on={!!rule} onClick={() => setChoosing(true)}>{rule ? `${rule.name}, ${target ? targetText(target, today) : 'paid with this'}` : 'Link a bill'}</Tag>}
        </div>
      </div>
      </Fields><Keys>
      <AmountPad press={press} clear={clear} className="max-h-[270px] min-h-[188px] flex-[3]" />
      <div className="sticky bottom-0 bg-bg pt-1.5">
        <BigButton disabled={!ready} onClick={() => void save()}>{busy ? 'Adding the picture…' : amount === 0 ? (paidBy ? 'Enter your share' : 'Enter an amount') : !category ? 'Choose a category' : shares === null ? 'Check the split' : abroad ? `Save ${formatForeign({ code: money.code, amount: typed })}, ${formatINR(amount)}` : `Save ${formatINR(amount)}`}</BigButton>
      </div>
      </Keys>
      {paying && <PaymentSheet mode={pay.mode} accountId={pay.accountId} onChange={choosePay} onClose={() => setPaying(false)} />}
      {splitting && <SplitSheet amount={amount} split={split} paidBy={paidBy} added={newPeople} onChange={(s, by, p) => { setSplit(s); setPaidBy(by); setNewPeople(p); }} onClose={() => setSplitting(false)} />}
      {choosingTrip && <TripPicker value={trip?.id ?? null} onChange={setTrip} onClose={() => setChoosingTrip(false)} />}
      {choosing && <LinkSheet value={rule?.id ?? null} date={when.date} except={entry?.id} onChange={setChoice} onClose={() => setChoosing(false)} />}
    </div>
  );
}

/** Expenses added before, ready to save again. A price typed first takes the place of the usual one. */
function Memories({ list, priceOf, onPick }: { list: Memory[]; priceOf: (m: Memory) => Paise; onPick: (m: Memory) => void }) {
  const { find } = useCategories();
  return (
    <div role="group" aria-label="Add again" className="no-bar -mx-4 h-[54px] overflow-x-auto px-4">
      <div className="mx-auto flex h-full w-max items-center gap-2">
        {list.map((m) => {
          const price = formatINR(priceOf(m)), about = `${find(m.categoryId).name}, ${MODES.find((x) => x.id === m.mode)!.short}`;
          return (
            <button key={m.key} type="button" onClick={() => onPick(m)} aria-label={`Add ${m.note}, ${price}, ${about}`} className="flex h-[50px] max-w-[210px] shrink-0 flex-col justify-center rounded-[18px] bg-fill px-4 text-left active:bg-fill2">
              <span className="block max-w-full truncate text-[15.5px] leading-5">{m.note} <b className="font-semibold tabular-nums">{price}</b></span><span className="block max-w-full truncate text-[12.5px] leading-4 text-second">{about}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

type Paying = { mode: Mode; accountId: string | null; onChange: (mode: Mode, accountId: string | null) => void };
const PaymentSheet = ({ onClose, ...props }: Paying & { onClose: () => void }) => <Sheet title="Paid With" onClose={onClose} leading={<span />} trailing={<DoneButton />}><SheetBody><div className="pb-5"><Payment {...props} /></div></SheetBody></Sheet>;
/** Closes by itself once there is nothing left to choose. */
function Payment({ mode, accountId, onChange }: Paying) {
  const close = useCloseSheet();
  return <PaymentPicker mode={mode} accountId={accountId} onChange={(m, a) => { onChange(m, a); if (m === 'cash' || m === mode) close(); }} />;
}

const Tag = ({ on, label, onClick, children }: { on: boolean; label?: string; onClick: () => void; children: any }) => (
  <button type="button" onClick={onClick} aria-label={label} className="relative flex min-h-11 items-center active:opacity-60"><span className={`flex h-[34px] max-w-[230px] items-center rounded-full bg-fill px-3.5 text-sub ${on ? '' : 'text-second'}`}><span className="truncate">{children}</span></span></button>
);

/** Shows the recurring expense's details, and asks whether this is its payment. */
function askAbout({ rule, target }: Match, paidOn: ISODate, today: ISODate, data: Data): Promise<string | null> {
  const { state } = statusOf(rule, data.entries, today);
  const after = target.replaces && rule.repeat.unit !== 'days' ? rule : payBill(rule, paidOn, target.due);
  return askChoice({
    title: `Is this for ${rule.name}?`,
    message: (
      <>
        <span className="mb-2.5 flex items-center justify-between gap-3 rounded-[18px] bg-fill px-3.5 py-2.5 text-label">
          <span><span className="block font-semibold">{formatINR(rule.amount)}</span><span className="block text-second">{repeatLabel(rule.repeat)}</span></span>
          <span className="text-right"><StateLabel state={target.replaces ? 'paid' : state === 'paid' ? 'due' : state} /><span className="block text-second">{target.replaces ? 'Added' : state === 'overdue' ? 'Since' : 'Due'} {nearDate(target.due, today)}</span></span>
        </span>
        {target.replaces
          ? `Kharchly already added this one. Yes replaces it with your expense, so it isn't counted twice.`
          : `Yes marks it as paid. The next one is due ${nearDate(nextOpen(after), today)}.`}
      </>
    ),
    choices: [{ value: 'yes', label: `Yes, it's for ${rule.name}`, look: 'main' }, { value: 'no', label: 'No, a separate expense' }, { value: 'back', label: 'Go Back' }],
  }).then((v) => (v === 'back' ? null : v));
}
