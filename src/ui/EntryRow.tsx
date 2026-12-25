import { IoPeople, IoRepeat } from 'react-icons/io5';
import { shortDate } from '../lib/dates.ts';
import { useAccounts, useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { paidBack } from '../lib/people.ts';
import { deleteEntry, useData } from '../lib/store.ts';
import { modeLabel, type Entry } from '../lib/types.ts';
import { Badge } from './List.tsx';
import { SwipeRow } from './SwipeRow.tsx';
import { useUI } from './nav.ts';

/** `full` shows what left the account, not what the expense cost after friends paid back. */
export function EntryRow({ entry, full, dated }: { entry: Entry; full?: boolean; dated?: boolean }) {
  const { edit } = useUI();
  const category = useCategories().find(entry.categoryId);
  const account = useAccounts().find(entry.accountId);
  const back = full ? 0 : paidBack(useData()).get(entry.id) ?? 0;
  const under = [back ? `${formatINR(back)} back` : null, dated ? shortDate(entry.date, entry.date) : entry.time].filter(Boolean).join(' · ');
  const details = [entry.note ? category.name : null, modeLabel(entry.mode), account?.name].filter(Boolean).join(' · ');
  return (
    <SwipeRow onOpen={() => edit(entry)} onDelete={() => void deleteEntry(entry)}>
      <Badge icon={category.icon} color={category.color} />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{entry.note || category.name}</span>
        <span className="flex items-center gap-1 text-sub text-second">{entry.recurringId && <IoRepeat className="shrink-0 text-[15px]" aria-label="Recurring" />}{entry.shares.length > 0 && <IoPeople className="shrink-0 text-[15px]" aria-label="Split" />}<span className="truncate">{details}</span></span>
      </span>
      <span className="shrink-0 text-right tabular-nums"><span className="block">{formatINR(entry.amount - back)}</span>{under && <span className="block text-sub text-second">{under}</span>}</span>
    </SwipeRow>
  );
}
