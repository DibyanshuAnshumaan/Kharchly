import { nearDate, type ISODate } from './dates.ts';
import { formatINR } from './money.ts';
import type { Tab } from './people.ts';

const MOST = 6;
/** A friendly note with what is still open, ready to send. Only the note that the person sends leaves the phone. */
export function reminder(name: string, tab: Tab, today: ISODate, nameOf: (e: Tab['theirs'][number]['entry']) => string, list = true): string {
  const open = tab.theirs.filter((d) => d.left > 0).sort((a, b) => (a.entry.date < b.entry.date ? 1 : -1));
  const lines = open.slice(0, MOST).map((d) => `• ${nameOf(d.entry)}, ${nearDate(d.entry.date, today)}: ${formatINR(d.left)}`);
  if (open.length > MOST) lines.push(`• and ${open.length - MOST} more: ${formatINR(open.slice(MOST).reduce((n, d) => n + d.left, 0))}`);
  return `Hi ${name}, a small reminder: ${formatINR(tab.net)} is still open between us.${list && lines.length ? `\n\n${lines.join('\n')}` : ''}\n\nPay me back whenever it suits you. Thanks!`;
}
