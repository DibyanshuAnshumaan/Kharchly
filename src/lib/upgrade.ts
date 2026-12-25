import { withTime } from './entries.ts';
import type { Account, Category, Entry, Recurring } from './types.ts';

// Records saved by older versions lack the newer fields. These fill them in as they are read.
type Old<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;
export const upEntry = (e: Old<Entry, 'time' | 'link'>): Entry => ({ ...withTime(e as Entry), link: e.link ?? null });
export const upCategory = (c: Old<Category, 'limits'>): Category => ({ limits: [], ...c });
export const upAccount = (a: Old<Account, 'opening'>): Account => ({ opening: null, ...a });
export const upRecurring = (r: Old<Recurring, 'auto'>): Recurring => ({ auto: true, ...r });
