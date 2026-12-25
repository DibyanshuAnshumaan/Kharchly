import { shortDate, timeText } from '../lib/dates.ts';
import { useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { paidBack } from '../lib/people.ts';
import { deleteEntry, useData } from '../lib/store.ts';
import type { Entry } from '../lib/types.ts';
import { Badge } from './List.tsx';
import { SwipeRow } from './SwipeRow.tsx';
import { useUI } from './nav.ts';

/** `full` shows what left the account, not what the expense cost after friends paid back. How it was paid is a tap away. */
export function EntryRow({ entry, full, dated }: { entry: Entry; full?: boolean; dated?: boolean }) {
  const { edit } = useUI();
  const category = useCategories().find(entry.categoryId);
  const data = useData();
  const back = full ? 0 : paidBack(data).get(entry.id) ?? 0;
  const details = [
    entry.note && entry.note.toLowerCase() !== category.name.toLowerCase() ? category.name : null, dated ? shortDate(entry.date, entry.date) : entry.time && timeText(entry.time),
    entry.paidBy ? `${data.people.find((p) => p.id === entry.paidBy)?.name ?? 'A friend'} paid` : null, back ? `${formatINR(back)} back` : entry.shares.length ? 'Split' : null,
  ].filter(Boolean).join(' · ');
  return (
    <SwipeRow onOpen={() => edit(entry)} onDelete={() => void deleteEntry(entry)}>
      <Badge icon={category.icon} color={category.color} />
      <span className="min-w-0 flex-1"><span className="block truncate">{entry.note || category.name}</span>{details && <span className="block truncate text-sub text-second">{details}</span>}</span>
      <span className="shrink-0 tabular-nums">{formatINR(entry.amount - back)}</span>
    </SwipeRow>
  );
}
