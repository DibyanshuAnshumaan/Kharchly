import { createContext, useContext } from 'react';
import type { MonthKey } from '../lib/dates.ts';
import type { Entry } from '../lib/types.ts';

export type Tab = 'home' | 'history' | 'goals' | 'settings';
export interface Filter { month: MonthKey; categoryId: string | null; query: string }
export interface UI {
  tab: Tab; page: string; filter: Filter;
  goTab: (tab: Tab) => void; push: (page: string) => void; back: () => void;
  setFilter: (f: Partial<Filter>) => void; add: () => void; edit: (e: Entry) => void;
}
export const UIContext = createContext<UI>(null as unknown as UI);
export const useUI = (): UI => useContext(UIContext);
