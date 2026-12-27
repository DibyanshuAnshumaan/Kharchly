import { useEffect, useState } from 'react';
import { IoChatbubbleOutline, IoCopyOutline, IoShareOutline } from 'react-icons/io5';
import { dayLabel } from '../lib/dates.ts';
import { DEVICE } from '../lib/device.ts';
import { useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { tabs, type Debt, type Tab } from '../lib/people.ts';
import { reminder } from '../lib/remind.ts';
import { newId, removePerson, savePerson, useStore } from '../lib/store.ts';
import type { Flow, Person } from '../lib/types.ts';
import { BigAmount } from '../ui/Figures.tsx';
import { Avatar, Badge, BigButton, Empty, Group, Row, Switch, TextField } from '../ui/List.tsx';
import { Page } from '../ui/Page.tsx';
import { askConfirm, GlassTextButton, Sheet, SheetBody, useCloseSheet } from '../ui/Sheet.tsx';
import { toast } from '../ui/Toast.tsx';
import { useBack, useUI } from '../ui/nav.ts';
import { SaveButton } from './Goals.tsx';
import { AddRow } from './Manage.tsx';
import { FlowRow, FlowSheet, kindOf } from './Money.tsx';

/** Everyone, and one amount for each: what they owe you, or what you owe them. */
export function FriendsPage() {
  const { data } = useStore();
  const { push } = useUI();
  const [adding, setAdding] = useState(false);
  const all = tabs(data);
  const rows = data.people.filter((p) => !p.archived).map((p) => ({ p, net: all.get(p.id)?.net ?? 0 })).sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.p.createdAt - b.p.createdAt);
  return (
    <Page title="Friends" back={useBack()}>
      {rows.length === 0
        ? <Empty icon="people" title="Split and settle up"><p className="mb-6">When you pay for friends, or a friend pays for you, tap <b className="font-semibold text-label">Split</b> while adding the expense. Kharchly keeps one amount per person.</p><BigButton onClick={() => setAdding(true)}>Add a Friend</BigButton></Empty>
        : (
          <Group footer="What you both owe is taken off each other, so there is only one amount to settle.">
            {rows.map(({ p, net }) => (
              <Row key={p.id} icon={<Avatar name={p.name} />} title={p.name} subtitle={net > 0 ? 'Owes you' : net < 0 ? 'You owe' : 'Settled up'} onClick={() => push(`person-${encodeURIComponent(p.id)}`)} chevron
                value={net ? <span className="tabular-nums">{formatINR(Math.abs(net))}</span> : undefined} />
            ))}
            <AddRow label="Add a Friend" onClick={() => setAdding(true)} />
          </Group>
        )}
      {adding && <PersonSheet onClose={() => setAdding(false)} />}
    </Page>
  );
}
type Item = { date: string; at: string } & ({ debt: Debt; yours: boolean } | { flow: Flow });
export function PersonPage({ id }: { id: string }) {
  const { today, data } = useStore();
  const { edit, add } = useUI();
  const back = useBack();
  const { find } = useCategories();
  const [flow, setFlow] = useState<Flow | 'back' | 'repay' | null>(null);
  const [editing, setEditing] = useState(false), [reminding, setReminding] = useState(false);
  const person = data.people.find((p) => p.id === id && !p.archived);
  useEffect(() => { if (!person) back.go(); }, [!person]);
  if (!person) return null;
  const tab = tabs(data).get(id);
  const net = tab?.net ?? 0;
  const at = (x: { date: string; time: string | null; createdAt: number }) => `${x.date} ${x.time ?? '     '} ${String(x.createdAt).padStart(15, '0')}`;
  const debt = (yours: boolean) => (d: Debt): Item => ({ date: d.entry.date, at: at(d.entry), debt: d, yours });
  const items: Item[] = [...(tab?.theirs ?? []).map(debt(false)), ...(tab?.yours ?? []).map(debt(true)), ...(tab?.paid ?? []).map((f) => ({ date: f.date, at: at(f), flow: f }))].sort((a, b) => (a.at < b.at ? 1 : -1));
  const days = new Map<string, Item[]>();
  for (const i of items) days.set(i.date, [...(days.get(i.date) ?? []), i]);
  const quiet = 'flex min-h-12 min-w-0 flex-1 items-center justify-center rounded-full bg-fill px-3 font-medium active:bg-fill2';
  return (
    <Page title={person.name} back={back} trailing={<GlassTextButton onClick={() => setEditing(true)}>Edit</GlassTextButton>}>
      <section className="mb-7 px-1">
        {net !== 0 ? (
          <>
            <h2 className="text-sub font-medium text-second">{net > 0 ? `${person.name} owes you` : `You owe ${person.name}`}</h2>
            <BigAmount value={Math.abs(net)} size={3.3} />
            <div className="mt-4"><BigButton onClick={() => setFlow(net > 0 ? 'back' : 'repay')}>{net > 0 ? 'Got Money Back' : 'Pay Back'}</BigButton></div>
            {net > 0 && <button type="button" className={`${quiet} mt-2.5 w-full gap-2`} onClick={() => setReminding(true)}><IoChatbubbleOutline className="text-[19px]" aria-hidden />Remind</button>}
          </>
        ) : (
          <>
            <h2 className="text-section font-bold tracking-[-0.02em]">All settled up</h2>
            <p className="mt-1 text-sub text-second">Neither of you owes the other anything.</p>
          </>
        )}
        <div className="mt-2.5 flex gap-2.5">
          <button type="button" className={quiet} onClick={() => add({ withFriend: id })}><span className="truncate">I paid</span></button>
          <button type="button" className={quiet} onClick={() => add({ paidBy: id })}><span className="truncate">{person.name} paid</span></button>
        </div>
      </section>
      {[...days].map(([date, list]) => (
        <section key={date} className="mb-5">
          <h2 className="px-4 pb-1.5 text-sub font-semibold text-second">{dayLabel(date, today)}</h2>
          <div className="card overflow-hidden rounded-[26px]">
            {list.map((i) => {
              if ('flow' in i) return <FlowRow key={i.flow.id} flow={i.flow} place={i.flow.to ?? i.flow.from!} onOpen={() => setFlow(i.flow)} />;
              const { entry, amount, left } = i.debt; const c = find(entry.categoryId);
              const state = left === 0 ? 'settled' : left < amount ? `${formatINR(left)} left` : 'not settled yet';
              return <Row key={`${entry.id}${i.yours}`} icon={<Badge icon={c.icon} color={c.color} />} title={entry.note || c.name} onClick={() => edit(entry)} chevron
                subtitle={i.yours ? `${person.name} paid, ${state}` : `You paid ${formatINR(entry.amount)}, ${state}`}
                value={<span className={`tabular-nums ${left === 0 ? 'text-second' : ''}`}>{i.yours ? formatINR(-amount) : formatINR(amount)}</span>} />;
            })}
          </div>
        </section>
      ))}
      {flow && (typeof flow === 'string' ? <FlowSheet kind={flow} person={person} onClose={() => setFlow(null)} /> : <FlowSheet kind={kindOf(flow)} flow={flow} onClose={() => setFlow(null)} />)}
      {reminding && tab && net > 0 && <RemindSheet person={person} tab={tab} onClose={() => setReminding(false)} />}
      {editing && <PersonSheet person={person} net={net} onClose={() => setEditing(false)} />}
    </Page>
  );
}

function PersonSheet({ person, net = 0, onClose }: { person?: Person; net?: number; onClose: () => void }) {
  const { people } = useStore().data;
  const [name, setName] = useState(person?.name ?? '');
  const clean = name.trim();
  const taken = people.some((p) => p.id !== person?.id && !p.archived && p.name.toLowerCase() === clean.toLowerCase());
  const save = () => savePerson(person ? { ...person, name: clean } : { id: newId(), name: clean, createdAt: Date.now(), archived: false });
  return (
    <Sheet tall title={person ? 'Edit Friend' : 'Add a Friend'} onClose={onClose} trailing={<SaveButton disabled={!clean || taken} save={save} />}>
      <SheetBody>
        <Group footer={taken ? <span className="text-danger">You already have a friend called {clean}.</span> : person ? undefined : `Only a name, and it stays on this ${DEVICE}. They get no message unless you send one.`}><TextField label="Name" value={name} onChange={setName} placeholder="Aman" maxLength={24} /></Group>
        {person && <Group><RemoveRow person={person} net={net} /></Group>}
      </SheetBody>
    </Sheet>
  );
}
function RemoveRow({ person, net }: { person: Person; net: number }) {
  const close = useCloseSheet();
  return <Row danger title="Remove Friend" onClick={async () => {
    const message = net === 0 ? 'Expenses you shared stay as they are.' : `${net > 0 ? `${person.name} still owes you` : `You still owe ${person.name}`} ${formatINR(Math.abs(net))}. Kharchly will stop showing it. The expenses stay.`;
    if (await askConfirm({ title: `Remove “${person.name}”?`, message, confirm: 'Remove', danger: true })) { close(); void removePerson(person); }
  }} />;
}

/** A message to a friend who owes something. It opens in an app of the person's choice, and nothing goes out before they send it there. */
function RemindSheet({ person, tab, onClose }: { person: Person; tab: Tab; onClose: () => void }) {
  const { today } = useStore(), { find } = useCategories();
  const [list, setList] = useState(true), [own, setOwn] = useState<string | null>(null);
  const text = own ?? reminder(person.name, tab, today, (e) => e.note || find(e.categoryId).name, list);
  return (
    <Sheet tall title={`Remind ${person.name}`} onClose={onClose}>
      <SheetBody>
        <textarea value={text} onChange={(e: any) => setOwn(e.target.value)} aria-label="Message" maxLength={1500} rows={7} className="card mb-4 block w-full resize-none rounded-[26px] px-4 py-3.5 outline-none focus-visible:outline-2 focus-visible:outline-tint" />
        {tab.theirs.some((d) => d.left > 0) && <Group><Switch label="List what it was for" checked={list} onChange={(on) => { setList(on); setOwn(null); }} /></Group>}
        <SendButtons text={text} />
      </SheetBody>
    </Sheet>
  );
}
function SendButtons({ text }: { text: string }) {
  const close = useCloseSheet(), ready = text.trim() !== '';
  const quiet = 'flex min-h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-fill px-3 font-medium active:bg-fill2 disabled:opacity-40';
  const share = async () => { try { await navigator.share({ text }); close(); } catch (e) { if ((e as DOMException).name !== 'AbortError') toast("Couldn't open the share menu. Copy the message instead."); } };
  const copy = async () => { try { await navigator.clipboard.writeText(text); toast('Message copied'); close(); } catch { toast("Couldn't copy it. Select the text and copy it yourself."); } };
  return (
    <>
      <BigButton disabled={!ready} onClick={() => { window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener'); close(); }}><IoChatbubbleOutline className="mr-2 text-[20px]" aria-hidden />Send in WhatsApp</BigButton>
      <div className="mt-2.5 flex gap-2.5">
        {typeof navigator.share === 'function' && <button type="button" className={quiet} disabled={!ready} onClick={() => void share()}><IoShareOutline className="text-[19px]" aria-hidden />Share</button>}
        <button type="button" className={quiet} disabled={!ready} onClick={() => void copy()}><IoCopyOutline className="text-[19px]" aria-hidden />Copy</button>
      </div>
      <p className="mt-3 px-3 text-center text-foot text-second">You choose the chat there, and nothing is sent until you send it.</p>
    </>
  );
}
