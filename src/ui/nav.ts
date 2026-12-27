import { createContext, useContext } from 'react';
import type { MonthKey } from '../lib/dates.ts';
import type { Narrow } from '../lib/search.ts';
import type { Entry } from '../lib/types.ts';
import type { Start } from '../screens/Expense.tsx';

export type Tab = 'home' | 'history' | 'bills' | 'insights' | 'money';
export const TABS: { id: Tab; label: string }[] = [{ id: 'home', label: 'Home' }, { id: 'history', label: 'History' }, { id: 'bills', label: 'Bills' }, { id: 'insights', label: 'Insights' }, { id: 'money', label: 'Money' }];
const PAGES: Record<string, string> = { settings: 'Settings', personalise: 'Personalise', cloud: 'Cloud Backup', recurring: 'Recurring', banks: 'Bank Accounts', cards: 'Credit Cards', friends: 'Friends' };
/** What History shows. `all` looks at every month instead of one. Choosing a month or a category from another page drops the rest. */
export interface Filter { month: MonthKey; all: boolean; categoryId: string | null; query: string; more: Narrow }
export interface UI {
  /** Pages opened on top of the tab, the front one last. */
  tab: Tab; pages: string[]; filter: Filter;
  goTab: (tab: Tab, page?: string) => void; push: (page: string) => void; back: () => void;
  setFilter: (f: Partial<Filter>) => void;
  /** Opens History with just this chosen, whatever was chosen there before. */
  inHistory: (f: Partial<Filter>) => void;
  /** Opens Quick Add, filled in for a recurring expense or a friend if one is given. */
  add: (start?: Start) => void; edit: (e: Entry) => void;
}
/** The same for rows, which would otherwise be drawn again whenever the page or a filter changes. The app sets it. */
export const act: Pick<UI, 'edit'> = { edit: () => {} };
export const SHORTCUTS: { keys: string[]; what: string }[] = [{ keys: ['N'], what: 'New expense' }, { keys: ['/'], what: 'Search' }, { keys: ['1', '…', '5'], what: 'Home to Money' }, { keys: ['←', '→'], what: 'Another month' }, { keys: ['Esc'], what: 'Close, or go back' }];
export const UIContext = createContext<UI>(null as unknown as UI);
export const useUI = (): UI => useContext(UIContext);
/** The back button of a page: where it leads, and going there. */
export function useBack(): { label: string; go: () => void } {
  const { tab, pages, back } = useUI();
  const under = pages.at(-2);
  return { label: (under && PAGES[under]) ?? TABS.find((t) => t.id === tab)!.label, go: back };
}
