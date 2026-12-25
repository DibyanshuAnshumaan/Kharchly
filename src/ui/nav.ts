import { createContext, useContext } from 'react';
import type { MonthKey } from '../lib/dates.ts';
import type { Entry, Recurring } from '../lib/types.ts';

export type Tab = 'home' | 'history' | 'insights' | 'money';
export interface Filter { month: MonthKey; categoryId: string | null; query: string }
export interface UI {
  /** Pages opened on top of the tab, the front one last. */
  tab: Tab; pages: string[]; filter: Filter;
  goTab: (tab: Tab) => void; push: (page: string) => void; back: () => void;
  setFilter: (f: Partial<Filter>) => void; 
  /** Opens Quick Add, filled in for a recurring expense if one is given. */
  add: (bill?: Recurring) => void; edit: (e: Entry) => void;
}
export const UIContext = createContext<UI>(null as unknown as UI);
export const useUI = (): UI => useContext(UIContext);
/** The back button of a page: where it leads, and going there. */
export function useBack(): { label: string; go: () => void } {
  const { tab, pages, back } = useUI();
  const under = pages.at(-2);
  return { label: under ? (under === 'cloud' ? 'Cloud Backup' : 'Settings') : { home: 'Home', history: 'History', insights: 'Insights', money: 'Money' }[tab], go: back };
}
