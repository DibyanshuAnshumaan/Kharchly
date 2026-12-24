import type { Category, Data, Settings } from './types.ts';

export const defaultCategories = (): Category[] => [
  { id: 'food', name: 'Food', icon: 'restaurant', color: 'orange', order: 0, archived: false },
  { id: 'travel', name: 'Travel', icon: 'car', color: 'blue', order: 1, archived: false },
  { id: 'rent', name: 'Rent', icon: 'home', color: 'violet', order: 2, archived: false },
  { id: 'study', name: 'Study', icon: 'book', color: 'aqua', order: 3, archived: false },
  { id: 'shopping', name: 'Shopping', icon: 'bag', color: 'magenta', order: 4, archived: false },
];
export const defaultSettings = (): Settings => ({
  key: 'settings', budgets: [], holdBills: true, openToAdd: false, lastMode: 'upi',
  lastAccount: { upi: null, card: null }, onboarded: false, lastBackupAt: null,
});
export const emptyData = (): Data => ({
  settings: defaultSettings(), categories: defaultCategories(), accounts: [], entries: [], recurring: [], goals: [],
});
