import { useEffect, useState } from 'react';
import { dayLabel } from '../lib/dates.ts';
import { useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { tabs, type Debt } from '../lib/people.ts';
import { removePerson, savePerson, useStore } from '../lib/store.ts';
import type { Flow, Person } from '../lib/types.ts';
import { Avatar, Badge, BigButton, Group, Row, TextField } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { askConfirm, GlassTextButton, Sheet, SheetBody, useCloseSheet } from '../ui/Sheet.tsx';
import { useBack, useUI } from '../ui/nav.ts';
import { SaveButton } from './Goals.tsx';
import { BigMoney, FlowRow, FlowSheet } from './Money.tsx';

export function PeopleSection() {
  const { data } = useStore();
  const { push } = useUI();
  const all = tabs(data);
  const rows = data.people.filter((p) => !p.archived).map((p) => ({ p, tab: all.get(p.id) })).sort((a, b) => (b.tab?.owed ?? 0) - (a.tab?.owed ?? 0) || a.p.createdAt - b.p.createdAt);
  const sum = rows.reduce((n, r) => n + (r.tab?.owed ?? 0), 0);
  return (
    <section className="mb-7">
      <div className="flex min-h-11 items-center justify-between pr-1 pl-1"><h2 className="text-section font-bold">Who Owes Me</h2>{sum > 0 && <span className="text-section font-bold tabular-nums">{formatINR(sum)}</span>}</div>
      <div className="overflow-hidden rounded-[24px] bg-cell">
        {rows.length === 0 && <p className="px-5 py-4 text-sub text-second">When you pay for friends too, tap <b className="font-semibold text-label">Split</b> while adding the expense. What each one owes you shows up here.</p>}
        {rows.map(({ p, tab }) => {
          const open = tab?.debts.filter((d) => d.left > 0).length ?? 0;
          return <Row key={p.id} icon={<Avatar name={p.name} />} title={p.name} subtitle={open ? `For ${open} ${open === 1 ? 'expense' : 'expenses'}` : undefined} onClick={() => push(`person-${encodeURIComponent(p.id)}`)} chevron
            value={tab?.owed ? <span className="font-semibold tabular-nums">{formatINR(tab.owed)}</span> : <span className="text-second">Settled up</span>} />;
        })}
      </div>
    </section>
  );
}

type Item = { date: string; at: string } & ({ debt: Debt } | { flow: Flow });
export function PersonPage({ id }: { id: string }) {
  const { today, data } = useStore();
  const { edit } = useUI();
  const back = useBack();
  const { find } = useCategories();
  const [flow, setFlow] = useState<Flow | 'new' | null>(null);
  const [editing, setEditing] = useState(false);
  const person = data.people.find((p) => p.id === id && !p.archived);
  useEffect(() => { if (!person) back.go(); }, [!person]);
  if (!person) return null;
  const tab = tabs(data).get(id);
  const owed = tab?.owed ?? 0;
  const at = (x: { date: string; time: string | null; createdAt: number }) => `${x.date} ${x.time ?? '     '} ${String(x.createdAt).padStart(15, '0')}`;
  const items: Item[] = [...(tab?.debts ?? []).map((debt) => ({ date: debt.entry.date, at: at(debt.entry), debt })), ...(tab?.paid ?? []).map((f) => ({ date: f.date, at: at(f), flow: f }))].sort((a, b) => (a.at < b.at ? 1 : -1));
  const days = new Map<string, Item[]>();
  for (const i of items) days.set(i.date, [...(days.get(i.date) ?? []), i]);
  return (
    <Page title={person.name} back={back} trailing={<GlassTextButton onClick={() => setEditing(true)}>Edit</GlassTextButton>}>
      <section className="mb-7 rounded-[28px] bg-cell p-5">
        {owed > 0 ? (
          <>
            <h2 className="text-sub text-second">{person.name} owes you</h2>
            <BigMoney value={owed} />
            <div className="mt-4"><BigButton onClick={() => setFlow('new')}>Got Money Back</BigButton></div>
          </>
        ) : (
          <>
            <h2 className="text-section font-bold">All settled up</h2>
            <p className="mt-1 text-sub text-second">{tab?.extra ? `${person.name} has paid you ${formatINR(tab.extra)} more than their share.` : `${person.name} doesn't owe you anything.`}</p>
          </>
        )}
      </section>
      {[...days].map(([date, list]) => (
        <section key={date} className="mb-5">
          <h2 className="px-4 pb-1.5 text-sub font-semibold text-second">{dayLabel(date, today)}</h2>
          <div className="overflow-hidden rounded-[24px] bg-cell">
            {list.map((i) => {
              if ('flow' in i) return <FlowRow key={i.flow.id} flow={i.flow} place={i.flow.to} onOpen={() => setFlow(i.flow)} />;
              const { entry, amount, left } = i.debt; const c = find(entry.categoryId);
              return <Row key={entry.id} icon={<Badge icon={c.icon} color={c.color} />} title={entry.note || c.name} subtitle={`${left === 0 ? 'Paid back' : left < amount ? `${formatINR(left)} left` : 'Not paid back yet'}, of ${formatINR(entry.amount)}`} value={formatINR(amount)} onClick={() => edit(entry)} chevron />;
            })}
          </div>
        </section>
      ))}
      <p className="px-4 text-foot text-second">Money paid back settles the oldest expense first, and takes it off what that expense cost you.</p>
      {flow && (flow === 'new' ? <FlowSheet kind="back" person={person} onClose={() => setFlow(null)} /> : <FlowSheet kind="back" flow={flow} onClose={() => setFlow(null)} />)}
      {editing && <PersonSheet person={person} owed={owed} onClose={() => setEditing(false)} />}
    </Page>
  );
}

function PersonSheet({ person, owed, onClose }: { person: Person; owed: number; onClose: () => void }) {
  const { people } = useStore().data;
  const [name, setName] = useState(person.name);
  const clean = name.trim();
  const taken = people.some((p) => p.id !== person.id && !p.archived && p.name.toLowerCase() === clean.toLowerCase());
  return (
    <Sheet tall title="Edit Friend" onClose={onClose} trailing={<SaveButton disabled={!clean || taken} save={() => savePerson({ ...person, name: clean })} />}>
      <SheetBody>
        <Group footer={taken ? <span className="text-danger">You already have a friend called {clean}.</span> : undefined}><TextField label="Name" value={name} onChange={setName} placeholder="Aman" maxLength={24} /></Group>
        <Group><RemoveRow person={person} owed={owed} /></Group>
      </SheetBody>
    </Sheet>
  );
}
function RemoveRow({ person, owed }: { person: Person; owed: number }) {
  const close = useCloseSheet();
  return <Row danger title="Remove Friend" onClick={async () => {
    const message = owed > 0 ? `${person.name} still owes you ${formatINR(owed)}. Kharchly will stop showing it. The expenses stay.` : 'Expenses you shared stay as they are.';
    if (await askConfirm({ title: `Remove “${person.name}”?`, message, confirm: 'Remove', danger: true })) { close(); void removePerson(person); }
  }} />;
}
