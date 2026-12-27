import { useState } from 'react';
import { IoCheckmark } from 'react-icons/io5';
import { shortDate } from '../lib/dates.ts';
import { bgOf } from '../lib/look.ts';
import { formatINR, paiseToTyped, typedToPaise } from '../lib/money.ts';
import { deleteGoal, fundOf, newId, newMove, saveGoal, savedIn, useStore } from '../lib/store.ts';
import type { Color, Goal } from '../lib/types.ts';
import { Badge, BigButton, Group, MoneyField, Row, Segmented, TextField } from '../ui/List.tsx';
import { askConfirm, DoneButton, GlassTextButton, RoundButton, Sheet, SheetBody, TextButton, useCloseSheet } from '../ui/Sheet.tsx';
import { AmountSheet } from './Amount.tsx';
import { FundNote } from './Leftover.tsx';
import { LookPicker } from './Manage.tsx';

export function GoalsSection() {
  const { data } = useStore();
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const goals = [...data.goals].sort((a, b) => a.createdAt - b.createdAt);
  const open = goals.find((g) => g.id === openId);
  return (
    <section>
      <div className="flex min-h-11 items-center justify-between pl-1"><h2 className="text-body font-semibold">Goals</h2>{goals.length > 0 && <TextButton onClick={() => setAdding(true)}>New Goal</TextButton>}</div>
      <div className="wide:grid wide:grid-cols-2 wide:gap-x-3">
      {goals.map((g) => (
        <button key={g.id} type="button" onClick={() => setOpenId(g.id)} className="card mb-3 block w-full rounded-[28px] p-4 text-left active:opacity-70">
          <span className="flex items-center gap-3">
            <Badge icon={g.icon} color={g.color} />
            <span className="min-w-0 flex-1"><span className="block truncate">{g.name}</span><span className="block truncate text-sub text-second">{formatINR(savedIn(g))} of {formatINR(g.target)}</span></span>
            <span className="text-second tabular-nums">{savedIn(g) >= g.target ? 'Reached' : `${Math.min(99, Math.floor((savedIn(g) / g.target) * 100))}%`}</span>
          </span>
          <Progress goal={g} bare />
        </button>
      ))}
      </div>
      {goals.length === 0 && (
        <div className="card rounded-[28px] px-5 pt-4 pb-5">
          <p className="mb-4 text-sub text-second">Set a target, then add money whenever you put some aside.</p>
          <BigButton onClick={() => setAdding(true)}>New Goal</BigButton>
        </div>
      )}
      {adding && <GoalForm onClose={() => setAdding(false)} />}
      {open && <GoalSheet goal={open} onClose={() => setOpenId(null)} />}
    </section>
  );
}

const status = (g: Goal) => { const left = g.target - savedIn(g); return left <= 0 ? 'Goal reached' : `${formatINR(left)} to go`; };

function Progress({ goal, bare }: { goal: Goal; /** Only the bar. */ bare?: boolean }) {
  const saved = savedIn(goal);
  const percent = Math.min(100, (saved / goal.target) * 100);
  const shown = saved >= goal.target ? 100 : Math.min(99, Math.floor(percent));
  return (
    <span className="mt-4 block">
      <span role="progressbar" aria-label={`${goal.name} progress`} aria-valuenow={shown} aria-valuemin={0} aria-valuemax={100} className="tube block h-1.5 rounded-full"><span className="block h-full overflow-hidden rounded-full">
        <span className={`liquid block h-full rounded-full transition-[width] duration-700 ease-ios ${bgOf[goal.color]}`} style={{ width: `${percent}%`, minWidth: saved > 0 ? 13 : 0 }} />
      </span></span>
      {!bare && <span className="mt-2 flex justify-between gap-3 text-sub"><span><b className="font-semibold">{formatINR(saved)}</b> <span className="text-second">of {formatINR(goal.target)}</span></span><span className="text-second tabular-nums">{shown}%</span></span>}
    </span>
  );
}

function GoalSheet({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const { today, data } = useStore(), fund = fundOf(data)?.id === goal.id;
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState(false);
  const moves = [...goal.moves].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));
  return (
    <Sheet tall title={goal.name} onClose={onClose} leading={<GlassTextButton onClick={() => setEditing(true)}>Edit</GlassTextButton>} trailing={<DoneButton />}>
      <SheetBody>
        <div className="card mb-4 rounded-[28px] p-4">
          <div className="flex items-center gap-3"><Badge icon={goal.icon} color={goal.color} size="lg" /><p className="text-title font-bold">{status(goal)}</p></div>
          <Progress goal={goal} />
        </div>
        {fund && <div className="mb-4"><FundNote /></div>}
        <div className="mb-7"><BigButton onClick={() => setMoving(true)}>Add or Withdraw</BigButton></div>
        {moves.length > 0 && (
          <Group title="Activity">
            {moves.map((m) => <Row key={m.id} title={m.amount > 0 ? 'Added' : 'Withdrawn'} subtitle={shortDate(m.date, today)} value={<span className="tabular-nums">{m.amount > 0 ? '+' : ''}{formatINR(m.amount)}</span>} />)}
          </Group>
        )}
        {editing && <GoalForm goal={goal} onClose={() => setEditing(false)} onDeleted={onClose} />}
        {moving && <MoveSheet goal={goal} onClose={() => setMoving(false)} />}
      </SheetBody>
    </Sheet>
  );
}
function MoveSheet({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const [kind, setKind] = useState<'add' | 'out'>('add');
  const saved = savedIn(goal);
  return (
    <AmountSheet title={kind === 'add' ? 'Add Money' : 'Withdraw'} start={0} onClose={onClose}
      top={<Segmented label="Add or withdraw" value={kind} options={[{ id: 'add', label: 'Add' }, { id: 'out', label: 'Withdraw' }]} onChange={setKind} />}
      check={(amount) => (kind === 'out' && amount > saved ? `You can withdraw up to ${formatINR(saved)}.` : null)}
      hint={`${formatINR(saved)} saved so far.`} action={(amount) => (amount === 0 ? 'Enter an amount' : `${kind === 'add' ? 'Add' : 'Withdraw'} ${formatINR(amount)}`)}
      save={(amount) => void saveGoal({ ...goal, moves: [...goal.moves, newMove(kind === 'add' ? amount : -amount)] })} />
  );
}

export function SaveButton({ disabled, save, label = 'Save' }: { disabled: boolean; save: () => Promise<boolean>; label?: string }) {
  const close = useCloseSheet();
  const [busy, setBusy] = useState(false);
  return <RoundButton prominent label={label} disabled={disabled || busy} onClick={async () => { setBusy(true); if (await save()) close(); else setBusy(false); }}><IoCheckmark aria-hidden /></RoundButton>;
}

function GoalForm({ goal, onClose, onDeleted }: { goal?: Goal; onClose: () => void; onDeleted?: () => void }) {
  const [name, setName] = useState(goal?.name ?? '');
  const [target, setTarget] = useState(goal ? paiseToTyped(goal.target) : '');
  const [already, setAlready] = useState('');
  const [icon, setIcon] = useState(goal?.icon ?? 'star');
  const [color, setColor] = useState<Color>(goal?.color ?? 'blue');
  const save = () => {
    const base = { name: name.trim(), target: typedToPaise(target), icon, color };
    if (goal) return saveGoal({ ...goal, ...base });
    const start = typedToPaise(already);
    return saveGoal({ ...base, id: newId(), createdAt: Date.now(), moves: start > 0 ? [newMove(start)] : [] });
  };
  return (
    <Sheet tall title={goal ? 'Edit Goal' : 'New Goal'} onClose={onClose} trailing={<SaveButton disabled={!name.trim() || typedToPaise(target) <= 0} save={save} />}>
      <SheetBody>
        <Group>
          <TextField label="Name" value={name} onChange={setName} placeholder="New laptop" />
          <MoneyField label="Target" value={target} onChange={setTarget} />
          {!goal && <MoneyField label="Already saved" value={already} onChange={setAlready} />}
        </Group>
        <LookPicker icon={icon} color={color} onIcon={setIcon} onColor={setColor} />
        {goal && <DeleteGoal goal={goal} onDeleted={onDeleted} />}
      </SheetBody>
    </Sheet>
  );
}
function DeleteGoal({ goal, onDeleted }: { goal: Goal; onDeleted?: (() => void) | undefined }) {
  return (
    <Group><Row danger title="Delete Goal" onClick={async () => {
      if (await askConfirm({ title: `Delete “${goal.name}”?`, message: 'Its progress and activity will be erased. This can’t be undone.', confirm: 'Delete', danger: true }) && await deleteGoal(goal.id)) onDeleted?.();
    }} /></Group>
  );
}
