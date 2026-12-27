import { useState } from 'react';
import { paiseToTyped, typedToPaise } from '../lib/money.ts';
import { isWide, WIDE, type Narrow } from '../lib/search.ts';
import { useStore } from '../lib/store.ts';
import { byStart } from '../lib/trips.ts';
import { MODES } from '../lib/types.ts';
import { Group, MoneyField, Segmented } from '../ui/List.tsx';
import { DoneButton, GlassTextButton, Sheet, SheetBody } from '../ui/Sheet.tsx';
import { useUI } from '../ui/nav.ts';
import { usePlaces } from './Money.tsx';

const Chip = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: any }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className="flex min-h-11 items-center active:opacity-60"><span className={`flex h-9 max-w-[240px] items-center rounded-full px-4 text-sub transition-colors duration-200 ${on ? 'bg-pri font-medium text-onpri' : 'bg-fill'}`}><span className="truncate">{children}</span></span></button>
);
const Chips = ({ label, children }: { label: string; children: any }) => (
  <section className="mb-5"><h3 className="pl-1 text-sub text-second">{label}</h3><div role="group" aria-label={label} className="flex flex-wrap gap-x-2">{children}</div></section>
);
/** Every choice works at once, so the list behind is already right when the sheet closes. */
export function FilterSheet({ onClose }: { onClose: () => void }) {
  const { filter, setFilter } = useUI(), { more, all } = filter;
  const { data } = useStore(), places = usePlaces(), trips = byStart(data.settings.trips);
  const [low, setLow] = useState(more.min === null ? '' : paiseToTyped(more.min)), [high, setHigh] = useState(more.max === null ? '' : paiseToTyped(more.max));
  const set = (patch: Partial<Narrow>) => setFilter({ more: { ...more, ...patch } });
  const flip = <T,>(list: T[], x: T): T[] => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  const price = (text: string) => typedToPaise(text) || null;
  const wrong = price(low) !== null && price(high) !== null && price(low)! > price(high)!;
  const clear = () => { setFilter({ more: WIDE, all: false }); setLow(''); setHigh(''); };
  return (
    <Sheet tall title="Filters" onClose={onClose} leading={isWide(more) && !all ? <span /> : <GlassTextButton onClick={clear}>Clear</GlassTextButton>} trailing={<DoneButton />}>
      <SheetBody>
        <Group footer={wrong ? <span className="text-danger">The lowest amount is above the highest.</span> : undefined}>
          <MoneyField label="At least" value={low} onChange={(v) => { setLow(v); set({ min: price(v) }); }} placeholder="Any" />
          <MoneyField label="At most" value={high} onChange={(v) => { setHigh(v); set({ max: price(v) }); }} placeholder="Any" />
        </Group>
        <div className="mb-5"><Segmented label="Which months" value={all ? 'all' : 'month'} options={[{ id: 'month', label: 'One month' }, { id: 'all', label: 'All months' }]} onChange={(v) => setFilter({ all: v === 'all' })} /></div>
        <Chips label="Paid with">{MODES.map((m) => <Chip key={m.id} on={more.modes.includes(m.id)} onClick={() => set({ modes: flip(more.modes, m.id) })}>{m.label}</Chip>)}</Chips>
        <Chips label="Account">{places.all.map((p) => <Chip key={p.id} on={more.places.includes(p.id)} onClick={() => set({ places: flip(more.places, p.id) })}>{p.name}</Chip>)}</Chips>
        {trips.length > 0 && <Chips label="Trip">{trips.map((t) => <Chip key={t.id} on={more.tripId === t.id} onClick={() => set({ tripId: more.tripId === t.id ? null : t.id })}>{t.name}</Chip>)}</Chips>}
      </SheetBody>
    </Sheet>
  );
}
