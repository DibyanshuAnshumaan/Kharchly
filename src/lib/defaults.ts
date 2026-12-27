import { defaultHome } from './home.ts';
import type { Category, Data, Phone, Settings } from './types.ts';

export const defaultCategories = (): Category[] => [
  { id: 'food', name: 'Food', icon: 'restaurant', color: 'orange', order: 0, archived: false, limits: [] },
  { id: 'travel', name: 'Travel', icon: 'car', color: 'blue', order: 1, archived: false, limits: [] },
  { id: 'rent', name: 'Rent', icon: 'home', color: 'violet', order: 2, archived: false, limits: [] },
  { id: 'study', name: 'Study', icon: 'book', color: 'aqua', order: 3, archived: false, limits: [] },
  { id: 'shopping', name: 'Shopping', icon: 'bag', color: 'magenta', order: 4, archived: false, limits: [] },
];
export const defaultPhone = (): Phone => ({ effects: 'auto', text: 'standard', buzz: false });
export const defaultSettings = (): Settings => ({
  key: 'settings', budgets: [], cashOpening: null, holdBills: true, openToAdd: false, lastMode: 'upi',
  lastAccount: { upi: null, card: null, credit: null, net: null }, remember: true, theme: 'system', accent: 'indigo', clock: '24', home: defaultHome(), hero: 'safe', phone: defaultPhone(), lock: null, cloud: null, onboarded: false, lastBackupAt: null,
  trips: [], unspent: 'ask', unspentFrom: null, leftovers: [], fundId: null,
});
export const emptyData = (): Data => ({
  settings: defaultSettings(), categories: defaultCategories(), accounts: [], entries: [], recurring: [], goals: [], flows: [], people: [],
});
