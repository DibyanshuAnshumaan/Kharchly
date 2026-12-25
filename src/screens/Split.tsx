import { useState } from 'react';
import { IoAdd, IoCheckmarkCircle, IoEllipseOutline } from 'react-icons/io5';
import { formatINR, type Paise } from '../lib/money.ts';
import { sharesFor, type Split } from '../lib/people.ts';
import { newId, useStore } from '../lib/store.ts';
import type { Person } from '../lib/types.ts';
import { Avatar, Group } from '../ui/List.tsx';
import { DoneButton, RoundButton, Sheet, SheetBody } from '../ui/Sheet.tsx';
import { AmountSheet } from './Amount.tsx';

interface Props { amount: Paise; split: Split; added: Person[]; onChange: (split: Split, added: Person[]) => void }
/** Chooses who shares an expense. New friends are only saved together with the expense. */
export const SplitSheet = ({ onClose, ...props }: Props & { onClose: () => void }) => (
  <Sheet tall title={props.amount ? `Split ${formatINR(props.amount)}` : 'Split'} onClose={onClose} leading={<span />} trailing={<DoneButton />}><SheetBody><Body {...props} /></SheetBody></Sheet>
);

function Body({ amount, split, added, onChange }: Props) {
  const { people } = useStore().data;
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<Person | null>(null);
  const inside = (id: string) => split.people.find((p) => p.id === id);
  const everyone = [...people, ...added].filter((p) => !p.archived || inside(p.id)).sort((a, b) => a.createdAt - b.createdAt);
  const shares = sharesFor(amount, split);
  const shareOf = (id: string) => shares?.find((s) => s.personId === id)?.amount ?? inside(id)?.fixed ?? null;
  const theirs = shares?.reduce((n, s) => n + s.amount, 0) ?? 0;
  const mine = amount - theirs;
  const toggle = (id: string) => onChange({ ...split, people: inside(id) ? split.people.filter((p) => p.id !== id) : [...split.people, { id, fixed: null }] }, added);
  const fix = (id: string, fixed: Paise | null) => onChange({ ...split, people: split.people.map((p) => (p.id === id ? { id, fixed } : p)) }, added);
  const clean = name.trim();
  const add = () => {
    if (!clean) return;
    const known = everyone.find((p) => p.name.toLowerCase() === clean.toLowerCase());
    const person = known ?? { id: newId(), name: clean, createdAt: Date.now(), archived: false };
    onChange({ ...split, people: inside(person.id) ? split.people : [...split.people, { id: person.id, fixed: null }] }, known ? added : [...added, person]);
    setName('');
  };
  const problem = amount > 0 && split.people.length > 0 && !shares ? `Those amounts come to more than ${formatINR(amount)}, or leave someone with nothing.` : null;
  return (
    <>
      <div className="mb-5 flex items-center gap-2">
        <input type="text" value={name} onChange={(e: any) => setName(e.target.value)} placeholder="Add a friend" aria-label="Friend's name" maxLength={24} autoCapitalize="words" autoComplete="off" enterKeyHint="done"
          onKeyDown={(e: any) => { if (e.key === 'Enter') add(); }}
          className="h-12 min-w-0 flex-1 rounded-full bg-cell px-5 outline-none focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-tint" />
        <RoundButton label="Add friend" prominent disabled={!clean} onClick={add}><IoAdd aria-hidden /></RoundButton>
      </div>
      {everyone.length > 0 && (
        <Group title="Who shares this?" footer={problem ? <span className="text-danger">{problem}</span> : 'Everyone ticked pays the same. Tap an amount to change it.'}>
          <Line name="You" on={split.me} onToggle={() => onChange({ ...split, me: !split.me }, added)} amount={split.people.length && shares && amount ? mine : null} />
          {everyone.map((p) => <Line key={p.id} name={p.name} on={!!inside(p.id)} onToggle={() => toggle(p.id)} amount={inside(p.id) && amount ? shareOf(p.id) : null} onAmount={() => setEditing(p)} />)}
        </Group>
      )}
      <p className="px-4 text-foot text-second">The full amount counts as spending now. When a friend pays you back, record it in Money, and your spending goes down by that much.</p>
      {editing && (
        <AmountSheet title={`${editing.name}'s Share`} start={shareOf(editing.id) ?? 0} allowZero onClose={() => setEditing(null)} hint={`Out of ${formatINR(amount)}`}
          check={(v) => (v > amount ? `That's more than ${formatINR(amount)}.` : null)} action={(v) => (v ? `Set ${formatINR(v)}` : 'Share Equally')} save={(v) => fix(editing.id, v || null)} />
      )}
    </>
  );
}

function Line({ name, on, amount, onToggle, onAmount }: { name: string; on: boolean; amount: Paise | null; onToggle: () => void; onAmount?: () => void }) {
  return (
    <div className="relative flex min-h-[56px] items-center pr-2 not-last:after:absolute not-last:after:right-4 not-last:after:bottom-0 not-last:after:left-[66px] not-last:after:h-px not-last:after:origin-bottom not-last:after:scale-y-50 not-last:after:bg-line">
      <button type="button" role="checkbox" aria-checked={on} aria-label={name} onClick={onToggle} className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 pl-4 text-left active:opacity-60">
        <Avatar name={name} /><span className="min-w-0 flex-1 truncate">{name}</span>
        {!on && <IoEllipseOutline className="mr-2 text-[26px] text-second/70" aria-hidden />}
      </button>
      {on && amount !== null && (onAmount
        ? <button type="button" onClick={onAmount} aria-label={`${name} pays ${formatINR(amount)}. Change`} className="flex min-h-11 items-center active:opacity-60"><span className="flex h-[34px] items-center rounded-full bg-fill px-3.5 font-medium tabular-nums">{formatINR(amount)}</span></button>
        : <span className="px-3.5 font-medium tabular-nums">{formatINR(amount)}</span>)}
      {on && <button type="button" tabIndex={-1} aria-hidden onClick={onToggle} className="flex size-11 items-center justify-center text-[26px] text-tint active:opacity-60"><IoCheckmarkCircle /></button>}
    </div>
  );
}
