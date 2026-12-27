import { memo } from 'react';
import { IoAttach } from 'react-icons/io5';
import { shortDate, timeText } from '../lib/dates.ts';
import { find } from '../lib/index.ts';
import { UNKNOWN } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { paidBack } from '../lib/people.ts';
import { useHasReceipt } from '../lib/receipts.ts';
import { deleteEntry } from '../lib/store.ts';
import { formatForeign } from '../lib/trips.ts';
import type { Data, Entry } from '../lib/types.ts';
import { Badge } from './List.tsx';
import { SwipeRow } from './SwipeRow.tsx';
import { act } from './nav.ts';

interface Props { entry: Entry; data: Data; /** Shows what left the account, not what the expense cost after friends paid back. */ full?: boolean; dated?: boolean }
const about = ({ entry, data, full }: Props) => ({ category: find(data.categories, entry.categoryId) ?? UNKNOWN, back: full ? 0 : paidBack(data).get(entry.id) ?? 0, payer: entry.paidBy ? find(data.people, entry.paidBy)?.name ?? 'A friend' : null });
/** Whether a row would look the same. Most rows do after any change, and then they aren't drawn again. */
function same(a: Props, b: Props): boolean {
  if (a.entry !== b.entry || a.full !== b.full || a.dated !== b.dated || a.data.settings.clock !== b.data.settings.clock) return false;
  if (a.data === b.data) return true;
  const x = about(a), y = about(b);
  return x.category === y.category && x.back === y.back && x.payer === y.payer;
}
/** A clip beside an expense that has a receipt. */
const Receipted = ({ id }: { id: string }) => (useHasReceipt(id) ? <IoAttach role="img" aria-label="Has a receipt" className="-mr-1.5 shrink-0 -rotate-45 text-[17px] text-second" /> : null);
/** How it was paid is a tap away. */
export const EntryRow = memo((props: Props) => {
  const { entry, dated } = props, { category, back, payer } = about(props);
  const details = [
    entry.note && entry.note.toLowerCase() !== category.name.toLowerCase() ? category.name : null, dated ? shortDate(entry.date, entry.date) : entry.time && timeText(entry.time),
    entry.foreign ? formatForeign(entry.foreign) : null, payer ? `${payer} paid` : null, back ? `${formatINR(back)} back` : entry.shares.length ? 'Split' : null,
  ].filter(Boolean).join(' · ');
  return (
    <SwipeRow onOpen={() => act.edit(entry)} onDelete={() => void deleteEntry(entry)}>
      <Badge icon={category.icon} color={category.color} />
      <span className="min-w-0 flex-1"><span className="block truncate">{entry.note || category.name}</span>{details && <span className="block truncate text-sub text-second">{details}</span>}</span>
      <Receipted id={entry.id} />
      <span className="shrink-0 tabular-nums">{formatINR(entry.amount - back)}</span>
    </SwipeRow>
  );
}, same);
