import type { ISODate, MonthKey } from './dates.ts';
import type { Paise } from './money.ts';

export type Mode = 'upi' | 'cash' | 'card';
export const MODES: { id: Mode; label: string }[] = [
  { id: 'upi', label: 'UPI' }, { id: 'cash', label: 'Cash' }, { id: 'card', label: 'Card' },
];
export const modeLabel = (m: Mode): string => MODES.find((x) => x.id === m)?.label ?? '';

export const COLORS = ['blue', 'orange', 'aqua', 'yellow', 'magenta', 'green', 'violet', 'red'] as const;
export type Color = (typeof COLORS)[number];

/** An amount that applies from a month until the next one in the list. 0 means none. */
export type FromMonth = { from: MonthKey; amount: Paise };
export interface Category { id: string; name: string; icon: string; color: Color; order: number; archived: boolean; limits: FromMonth[] }
/** What an account held at the moment the person entered it. Only what happened after that changes the balance. */
export interface Opening { amount: Paise; date: ISODate; time: string; setAt: number }
export interface Account { id: string; name: string; order: number; archived: boolean; opening: Opening | null }

/** Where money sits: an account's id, or cash. */
export type Place = string;
export const CASH: Place = 'cash';
/** Money received (`from` is empty) or moved between two places. Neither is spending. */
export interface Flow { id: string; amount: Paise; from: Place | null; to: Place; note: string; date: ISODate; time: string | null; createdAt: number }

export interface Entry {
  id: string; amount: Paise; categoryId: string; note: string;
  mode: Mode; accountId: string | null; date: ISODate; createdAt: number;
  /** 'HH:MM'. Empty for recurring expenses, which are added for a day and not a moment. */
  time: string | null;
  /** Set when a recurring expense added this entry. */
  recurringId: string | null;
  /** Set when the person logged this as the payment for a recurring expense. */
  link: Link | null;
}

export type Schedule = { start: ISODate; processedThrough: ISODate | null };
/** Which due date a payment settled, and the bill's schedule either side of it, so it can be undone. */
export interface Link { ruleId: string; due: ISODate; before: Schedule; after: Schedule }

export type RepeatUnit = 'week' | 'month' | 'year' | 'days';
export interface Repeat { unit: RepeatUnit; every: number }

export interface Recurring {
  id: string; name: string; amount: Paise; categoryId: string; mode: Mode; accountId: string | null;
  /** First due date. Every later date is counted from this one. */
  start: ISODate; repeat: Repeat; paused: boolean; createdAt: number;
  /** true: added on the due date. false: stays due until the person logs the payment or skips it. */
  auto: boolean;
  /** Every due date up to and including this one has been dealt with. */
  processedThrough: ISODate | null;
}

export interface GoalMove { id: string; amount: Paise; date: ISODate; createdAt: number } // negative = withdrawn
export interface Goal { id: string; name: string; target: Paise; icon: string; color: Color; createdAt: number; moves: GoalMove[] }

export interface Settings {
  key: 'settings';
  /** Each budget applies from its month until the next one. */
  budgets: FromMonth[];
  cashOpening: Opening | null;
  holdBills: boolean; openToAdd: boolean;
  lastMode: Mode; lastAccount: { upi: string | null; card: string | null };
  onboarded: boolean; lastBackupAt: number | null;
}

export interface Data {
  settings: Settings; categories: Category[]; accounts: Account[];
  entries: Entry[]; recurring: Recurring[]; goals: Goal[]; flows: Flow[];
}
