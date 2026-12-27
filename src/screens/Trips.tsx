import { useEffect, useState } from 'react';
import { IoAirplaneOutline, IoCheckmark } from 'react-icons/io5';
import { byCategory } from '../lib/budget.ts';
import { addDays, dayLabel, nearDate, type ISODate } from '../lib/dates.ts';
import { latest } from '../lib/index.ts';
import { bgOf, useCategories } from '../lib/look.ts';
import { formatINR, paiseToTyped, typedToPaise } from '../lib/money.ts';
import { WIDE } from '../lib/search.ts';
import { deleteTrip, newId, putInTrip, saveTrip, useStore } from '../lib/store.ts';
import { byStart, cleanRate, CURRENCIES, formatForeign, isRate, missedBy, toRupees, tripNow, tripOn, tripsNear, type TripNow } from '../lib/trips.ts';
import type { Entry, Trip } from '../lib/types.ts';
import { EntryRow } from '../ui/EntryRow.tsx';
import { BigAmount, Tube } from '../ui/Figures.tsx';
import { AddMore, BigButton, Empty, Group, Meter, MoneyField, Row, SelectField, Switch, TextField, Well } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { DatePill } from '../ui/Pickers.tsx';
import { askConfirm, DoneButton, GlassTextButton, Sheet, SheetBody, TextButton, useCloseSheet } from '../ui/Sheet.tsx';
import { useBack, useUI } from '../ui/nav.ts';
import { SaveButton } from './Goals.tsx';
import { Section, SectionHead } from './Home.tsx';

const pageOf = (t: Trip) => `trip-${encodeURIComponent(t.id)}`;
const datesOf = (t: Trip, today: ISODate) => (t.end === null ? `From ${nearDate(t.start, today)}` : t.start === t.end ? nearDate(t.start, today) : `${nearDate(t.start, today)} to ${nearDate(t.end, today)}`);
const Plane = () => <Well><IoAirplaneOutline aria-hidden /></Well>;
const spentOf = (t: Trip, now: TripNow) => <span className="tabular-nums">{formatINR(now.spent)}{t.budget !== null && <span className="text-sub text-second"> of {formatINR(t.budget)}</span>}</span>;
const tone = (percent: number) => (percent > 100 ? 'over' : percent >= 80 ? 'near' : 'fine');

/** In Money: every trip, the latest first. */
export function TripsSection() {
  const { today, data } = useStore();
  const { push } = useUI();
  const [adding, setAdding] = useState(false);
  const trips = byStart(data.settings.trips);
  return (
    <section className="mb-7">
      <SectionHead title="Trips" action={trips.length > 0 && <TextButton onClick={() => setAdding(true)}>New Trip</TextButton>} />
      <div className="card overflow-hidden rounded-[26px]">
        {trips.map((t) => <Row key={t.id} icon={<Plane />} title={t.name} subtitle={datesOf(t, today)} value={<span className="tabular-nums">{formatINR(tripNow(t, data, today).spent)}</span>} onClick={() => push(pageOf(t))} chevron />)}
        {!trips.length && <Row icon={<Plane />} title="Plan a trip" subtitle="A budget of its own, and other currencies" onClick={() => setAdding(true)} chevron />}
      </div>
      {adding && <TripForm onClose={() => setAdding(false)} onSaved={(t) => push(pageOf(t))} />}
    </section>
  );
}

/** On Home, while a trip is on. */
export function CurrentTrip() {
  const { today, data } = useStore();
  const { push } = useUI();
  const t = tripOn(data.settings.trips, today);
  if (!t) return null;
  const now = tripNow(t, data, today), percent = t.budget ? Math.floor((now.spent * 100) / t.budget) : 0;
  return (
    <Section title={t.name}>
      <Row icon={<Plane />} title={spentOf(t, now)} subtitle={[now.days ? `Day ${now.day} of ${now.days}` : `Day ${now.day}`, now.left !== null && now.left < 0 ? `${formatINR(-now.left)} over` : now.perDay !== null && `${formatINR(now.perDay)} a day left`].filter(Boolean).join(' · ')} onClick={() => push(pageOf(t))} chevron>
        {t.budget !== null && <span className="my-1.5 block"><Meter percent={percent} tone={tone(percent)} label={`${percent}% of the trip's budget used`} /></span>}
      </Row>
    </Section>
  );
}

const STEP = 60;
export function TripPage({ id }: { id: string }) {
  const { today, data } = useStore();
  const { add, inHistory } = useUI();
  const back = useBack();
  const { find } = useCategories();
  const [editing, setEditing] = useState(false), [shown, setShown] = useState(STEP);
  const trip = data.settings.trips.find((t) => t.id === id);
  useEffect(() => { if (!trip) back.go(); }, [!trip]);
  if (!trip) return null;
  const now = tripNow(trip, data, today), list = latest(data.entries.filter((e) => e.tripId === id)), missed = missedBy(trip, data.entries, today);
  const days = new Map<string, Entry[]>();
  for (const e of list.slice(0, shown)) { const l = days.get(e.date); if (l) l.push(e); else days.set(e.date, [e]); }
  const when = now.state === 'ahead' ? `Starts ${dayLabel(trip.start, today)}` : now.state === 'over' ? datesOf(trip, today) : now.days ? `Day ${now.day} of ${now.days}` : `Day ${now.day}`;
  const line = now.left === null ? when : now.left < 0 ? `${formatINR(-now.left)} over your ${formatINR(trip.budget!)} budget` : `${formatINR(now.left)} left of ${formatINR(trip.budget!)}${now.perDay !== null && now.state === 'on' ? `, ${formatINR(now.perDay)} a day` : ''}`;
  return (
    <Page title={trip.name} back={back} trailing={<GlassTextButton onClick={() => setEditing(true)}>Edit</GlassTextButton>}>
      <section className="mb-7 px-1">
        <h2 className="text-sub font-medium text-second">{now.left === null ? 'Spent' : `Spent · ${when}`}</h2>
        <BigAmount value={now.spent} size={3.3} danger={now.left !== null && now.left < 0} />
        <p className="mt-1.5 text-sub text-second">{line}</p>
        {trip.budget !== null && <div className="mt-4"><Tube whole={Math.max(trip.budget, now.spent)} label={`${formatINR(now.spent)} spent of ${formatINR(trip.budget)}`} parts={[{ amount: now.spent, cls: now.spent > trip.budget ? 'bg-danger' : 'bg-pri' }]} /></div>}
        <div className="mt-4"><BigButton onClick={() => add({ tripId: id })}>Add Expense</BigButton></div>
      </section>
      {missed.length > 0 && <Group footer="Bills are left out, because they come due wherever you are."><Row tint title={`Add ${missed.length} ${missed.length === 1 ? 'expense' : 'expenses'} from these dates`} value={<span className="text-second tabular-nums">{formatINR(missed.reduce((n, e) => n + e.amount, 0))}</span>} onClick={() => void putInTrip(missed, trip)} /></Group>}
      {(trip.code || now.foreign.length > 0) && (
        <Group footer={trip.code ? `You entered this rate. Expenses keep the one they were saved with.` : undefined}>
          {trip.code && trip.rate && <Row title={`${trip.code} 1`} value={<span className="text-second tabular-nums">₹{trip.rate}</span>} onClick={() => setEditing(true)} chevron />}
          {now.foreign.map((f) => <Row key={f.code} title={`Paid in ${f.code}`} value={<span className="tabular-nums">{formatForeign(f)}</span>} />)}
        </Group>
      )}
      {now.spent > 0 && (
        <Group title="By category">
          {byCategory(now.entries).map(({ categoryId, amount }) => { const c = find(categoryId); return <Row key={categoryId} dot icon={<span aria-hidden className={`mx-1 size-2.5 shrink-0 rounded-full ${bgOf[c.color]}`} />} title={c.name} value={<span className="tabular-nums">{formatINR(amount)}</span>} onClick={() => inHistory({ all: true, categoryId, more: { ...WIDE, tripId: id } })} />; })}
        </Group>
      )}
      {[...days].map(([date, rows]) => (
        <section key={date} className="day mb-5" style={{ containIntrinsicBlockSize: `auto ${rows.length * 60 + 26}px` }}>
          <h2 className="px-4 pb-1.5 text-sub font-semibold text-second">{dayLabel(date, today)}</h2>
          <div className="card overflow-hidden rounded-[26px]">{rows.map((e) => <EntryRow key={e.id} entry={e} data={data} />)}</div>
        </section>
      ))}
      {list.length > shown && <AddMore onClick={() => setShown(shown + STEP)} />}
      {!list.length && <Empty icon="airplane" title="No expenses yet">{now.state === 'ahead' ? 'Tickets and bookings can go in already.' : 'What you spend on this trip shows up here.'}</Empty>}
      {editing && <TripForm trip={trip} onClose={() => setEditing(false)} />}
    </Page>
  );
}

export function TripForm({ trip, onClose, onSaved }: { trip?: Trip; onClose: () => void; onSaved?: (t: Trip) => void }) {
  const { today } = useStore();
  const [name, setName] = useState(trip?.name ?? ''), [budget, setBudget] = useState(trip?.budget ? paiseToTyped(trip.budget) : '');
  const [code, setCode] = useState(trip?.code ?? ''), [rate, setRate] = useState(trip?.rate ? String(trip.rate) : '');
  const [start, setStart] = useState(trip?.start ?? today), [end, setEnd] = useState<ISODate | null>(trip ? trip.end : addDays(today, 6));
  const [apart, setApart] = useState(trip?.apart ?? true);
  const value = Number(rate), known = code === '' || isRate(value);
  const save = async () => {
    const made: Trip = { id: trip?.id ?? newId(), name: name.trim(), start, end, budget: typedToPaise(budget) || null, apart, code: code || null, rate: code ? value : null, createdAt: trip?.createdAt ?? Date.now() };
    const ok = await saveTrip(made); if (ok) onSaved?.(made);
    return ok;
  };
  return (
    <Sheet tall title={trip ? 'Edit Trip' : 'New Trip'} onClose={onClose} trailing={<SaveButton disabled={!name.trim() || !known} save={save} />}>
      <SheetBody>
        <Group>
          <TextField label="Name" value={name} onChange={setName} placeholder="Goa" maxLength={30} />
          <MoneyField label="Budget" value={budget} onChange={setBudget} placeholder="Optional" />
        </Group>
        <Group footer={code === '' ? 'Pay in another currency there, and Kharchly turns it into rupees.' : isRate(value) ? `${code} 100 is ${formatINR(toRupees(100_00, value))}. Kharchly doesn't look rates up, so use what your card or money changer gives you.` : `Enter what 1 ${code} costs you in rupees. Kharchly doesn't look rates up.`}>
          <SelectField label="Currency" value={code} options={[{ value: '', label: 'Only rupees' }, ...CURRENCIES.map((c) => ({ value: c.code, label: `${c.name} (${c.code})` }))]} onChange={setCode} />
          {code !== '' && <RateField code={code} value={rate} onChange={setRate} />}
        </Group>
        <Group>
          <Row title="First day" value={<DatePill label="First day" value={start} format={(d) => dayLabel(d, today)} onChange={(d) => { setStart(d); if (end !== null && end < d) setEnd(d); }} />} />
          {end !== null && <Row title="Last day" value={<DatePill label="Last day" value={end} format={(d) => dayLabel(d, today)} onChange={(d) => setEnd(d < start ? start : d)} />} />}
          <Switch label="I know the last day" checked={end !== null} onChange={(on) => setEnd(on ? addDays(start < today ? today : start, start < today ? 0 : 6) : null)} />
        </Group>
        <Group footer={apart ? "Its expenses don't touch your monthly budget, category limits or safe to spend. History and Insights still show them." : 'Its expenses count in your monthly budget like any others.'}>
          <Switch label="Keep out of the monthly budget" checked={apart} onChange={setApart} />
        </Group>
        {trip && <DeleteRow trip={trip} />}
      </SheetBody>
    </Sheet>
  );
}
function RateField({ code, value, onChange }: { code: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="relative flex min-h-[52px] w-full items-center gap-3 px-4 py-2">
      <span className="shrink-0">1 {code} is</span>
      <span className="flex min-w-0 flex-1 items-center justify-end"><span className={value ? '' : 'text-second'}>₹</span>
        <input type="text" inputMode="decimal" value={value} placeholder="0" autoComplete="off" enterKeyHint="done" aria-label={`Rupees for 1 ${code}`} style={{ width: `calc(${Math.max(value.length, 1)}ch + 4px)` }}
          onKeyDown={(e: any) => { if (e.key === 'Enter') e.target.blur(); }} onChange={(e: any) => onChange(cleanRate(e.target.value))} className="min-h-11 max-w-full bg-transparent text-right tabular-nums outline-none" /></span>
    </label>
  );
}
function DeleteRow({ trip }: { trip: Trip }) {
  const close = useCloseSheet();
  return <Group><Row danger title="Delete Trip" onClick={async () => {
    if (await askConfirm({ title: `Delete “${trip.name}”?`, message: `Its expenses stay in History.${trip.apart ? ' They count in your monthly budget again.' : ''}`, confirm: 'Delete', danger: true }) && await deleteTrip(trip)) close();
  }} /></Group>;
}

/** Which trip an expense belongs to, from Quick Add. */
export function TripPicker({ value, onChange, onClose }: { value: string | null; onChange: (id: string | null) => void; onClose: () => void }) {
  const { today, data } = useStore();
  const near = tripsNear(data.settings.trips, today), mine = data.settings.trips.find((t) => t.id === value);
  return <Sheet title="Trip" onClose={onClose} leading={<span />} trailing={<DoneButton />}><SheetBody><Choices list={mine && !near.includes(mine) ? [mine, ...near] : near} value={value} onChange={onChange} today={today} /></SheetBody></Sheet>;
}
function Choices({ list, value, onChange, today }: { list: Trip[]; value: string | null; onChange: (id: string | null) => void; today: ISODate }) {
  const close = useCloseSheet();
  const pick = (id: string | null) => { onChange(id); close(); };
  const tick = (on: boolean) => (on ? <IoCheckmark className="text-[20px] text-tint" role="img" aria-label="Chosen" /> : undefined);
  return (
    <Group>
      <Row title="Not on a trip" value={tick(value === null)} onClick={() => pick(null)} />
      {list.map((t) => <Row key={t.id} title={t.name} subtitle={datesOf(t, today)} value={tick(t.id === value)} onClick={() => pick(t.id)} />)}
    </Group>
  );
}
