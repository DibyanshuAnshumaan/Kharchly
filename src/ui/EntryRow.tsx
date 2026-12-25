import { IoRepeat } from 'react-icons/io5';
import { useAccounts, useCategories } from '../lib/look.ts';
import { formatINR } from '../lib/money.ts';
import { deleteEntry } from '../lib/store.ts';
import { modeLabel, type Entry } from '../lib/types.ts';
import { Badge } from './List.tsx';
import { SwipeRow } from './SwipeRow.tsx';
import { useUI } from './nav.ts';

export function EntryRow({ entry }: { entry: Entry }) {
  const { edit } = useUI();
  const category = useCategories().find(entry.categoryId);
  const account = useAccounts().find(entry.accountId);
  const details = [entry.note ? category.name : null, modeLabel(entry.mode), account?.name].filter(Boolean).join(' · ');
  return (
    <SwipeRow onOpen={() => edit(entry)} onDelete={() => void deleteEntry(entry)}>
      <Badge icon={category.icon} color={category.color} />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{entry.note || category.name}</span>
        <span className="flex items-center gap-1 text-sub text-second">{entry.recurringId && <IoRepeat className="shrink-0 text-[15px]" aria-label="Recurring" />}<span className="truncate">{details}</span></span>
      </span>
      <span className="shrink-0 text-right tabular-nums"><span className="block">{formatINR(entry.amount)}</span>{entry.time && <span className="block text-sub text-second">{entry.time}</span>}</span>
    </SwipeRow>
  );
}
