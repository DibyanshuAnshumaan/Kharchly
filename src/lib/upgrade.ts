import { defaultSettings } from './defaults.ts';
import { cleanHome } from './home.ts';
import { withTime } from './entries.ts';
import type { Account, Category, Entry, Flow, Recurring, Settings } from './types.ts';

// Records saved by older versions lack the newer fields. These fill them in as they are read.
type Old<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
const whole = (e: Old<Entry, 'time' | 'link' | 'shares' | 'paidBy'>): e is Entry => e.link !== undefined && e.shares !== undefined && e.paidBy !== undefined && (e.time === null || (typeof e.time === 'string' && e.time.length === 5));
export const upEntry = (e: Old<Entry, 'time' | 'link' | 'shares' | 'paidBy'>): Entry => (whole(e) ? e : { ...withTime(e as Entry), link: e.link ?? null, shares: e.shares ?? [], paidBy: e.paidBy ?? null });
export const upCategory = (c: Old<Category, 'limits'>): Category => ({ limits: [], ...c });
export const upAccount = (a: Old<Account, 'opening' | 'kind' | 'card'>): Account => ({ opening: null, kind: null, card: null, ...a });
export const upRecurring = (r: Old<Recurring, 'auto'>): Recurring => ({ auto: true, ...r });
export const upFlow = (f: Old<Flow, 'personId'>): Flow => ({ personId: null, ...f });
export function upSettings(s: Partial<Settings>): Settings {
  const base = defaultSettings();
  return { ...base, ...s, lastAccount: { ...base.lastAccount, ...s.lastAccount }, home: cleanHome(s.home), phone: { ...base.phone, ...s.phone } };
}
