import type { ISODate, MonthKey } from './dates.ts';
import type { Hero, HomeRow } from './home.ts';
import type { Paise } from './money.ts';

export type Mode = 'upi' | 'cash' | 'card' | 'credit' | 'net';
/** 'card' is a debit card. It was the only kind of card before version 1.5.0. */
export const MODES: { id: Mode; label: string; short: string }[] = [
  { id: 'upi', label: 'UPI', short: 'UPI' }, { id: 'cash', label: 'Cash', short: 'Cash' }, { id: 'card', label: 'Debit Card', short: 'Debit' },
  { id: 'credit', label: 'Credit Card', short: 'Credit' }, { id: 'net', label: 'Net Banking', short: 'Net Bank' },
];
export const modeLabel = (m: Mode): string => MODES.find((x) => x.id === m)?.label ?? '';

export const COLORS = ['blue', 'orange', 'aqua', 'yellow', 'magenta', 'green', 'violet', 'red'] as const;
export type Color = (typeof COLORS)[number];

/** An amount that applies from a month until the next one in the list. 0 means none. */
export type FromMonth = { from: MonthKey; amount: Paise };
export interface Category { id: string; name: string; icon: string; color: Color; order: number; archived: boolean; limits: FromMonth[] }
/** What an account held at the moment the person entered it. Only what happened after that changes the balance. */
export interface Opening { amount: Paise; date: ISODate; time: string; setAt: number }
export type AccountKind = 'savings' | 'salary' | 'current' | 'minor' | 'credit';
export const KINDS: { id: AccountKind; label: string }[] = [
  { id: 'savings', label: 'Savings Account' }, { id: 'salary', label: 'Salary Account' }, { id: 'current', label: 'Current Account' },
  { id: 'minor', label: 'Minor Account' }, { id: 'credit', label: 'Credit Card' },
];
/** `kind` is empty for accounts added before version 1.5.0, until the person picks one. A credit card's balance is negative while money is owed on it. */
export interface Account { id: string; name: string; kind: AccountKind | null; order: number; archived: boolean; opening: Opening | null;
  /** Only for a credit card, and only what the person has filled in. */
  card: CardInfo | null;
}
/** A credit card's limit, and the days of the month its statement comes and its bill is due. */
export interface CardInfo { limit: Paise | null; statementDay: number | null; dueDay: number | null; /** One of FACES, once the person has picked one. */ look?: string }
/** How a credit card can look, the same nine as in the iPhone app. The first three are given out in turn. */
export const FACES = [
  { id: 'midnight', label: 'Midnight' }, { id: 'lagoon', label: 'Lagoon' }, { id: 'plum', label: 'Plum' }, { id: 'ocean', label: 'Ocean' }, { id: 'forest', label: 'Forest' },
  { id: 'sunset', label: 'Sunset' }, { id: 'rose', label: 'Rose' }, { id: 'copper', label: 'Copper' }, { id: 'graphite', label: 'Graphite' },
] as const;
export const isCard = (a: Pick<Account, 'kind'> | null | undefined): boolean => a?.kind === 'credit';
/** Whether an account can be used with a payment mode. UPI works with bank accounts and with some credit cards. */
export const canPay = (mode: Mode, a: Pick<Account, 'kind'>): boolean => (mode === 'credit' ? isCard(a) : mode === 'upi' ? true : mode !== 'cash' && !isCard(a));

/** Where money sits: an account's id, or cash. */
export type Place = string;
export const CASH: Place = 'cash';
/** Money received (`from` is empty), moved between two places, or paid to a friend (`to` is empty). None of it is spending. */
export interface Flow { id: string; amount: Paise; from: Place | null; to: Place | null; note: string; date: ISODate; time: string | null; createdAt: number;
  /** Set when a friend pays back what they owe, or is paid back what they were owed. */
  personId: string | null;
}

export interface Person { id: string; name: string; createdAt: number; archived: boolean }
/** What one friend owes for one expense. */
export interface Share { personId: string; amount: Paise }

export interface Entry {
  id: string; amount: Paise; categoryId: string; note: string;
  mode: Mode; accountId: string | null; date: ISODate; createdAt: number;
  /** 'HH:MM'. Empty for recurring expenses, which are added for a day and not a moment. */
  time: string | null;
  /** Set when a recurring expense added this entry. */
  recurringId: string | null;
  /** Set when the person logged this as the payment for a recurring expense. */
  link: Link | null;
  /** Friends who owe part of this. */
  shares: Share[];
  /** The friend who paid. The amount is then only this person's own share, and no account of theirs changes. */
  paidBy: string | null;
  /** These two are only there when they mean something, so older expenses and older versions stay as they are. */
  tripId?: string;
  foreign?: Foreign;
}
/** What was paid in another currency, in hundredths of it, and how many rupees one of it was. The expense's own amount is always in rupees. */
export interface Foreign { code: string; amount: number; rate: number }

export interface Trip {
  id: string; name: string; start: ISODate; /** Empty while it isn't known yet. */ end: ISODate | null;
  budget: Paise | null;
  /** Its expenses count only for the trip, and leave the monthly budget and the limits alone. */
  apart: boolean;
  /** The currency paid with there, and what one of it is in rupees. The person enters it: Kharchly looks nothing up. */
  code: string | null; rate: number | null;
  createdAt: number;
}
/** What to do with budget that is left when a month ends. */
export type Unspent = 'ask' | 'next' | 'off';
/** What the person chose for one month's leftover: on to the next month, into the Emergency Fund, or nothing. */
export interface Leftover { month: MonthKey; to: 'next' | 'fund' | 'none' }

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

export type Theme = 'system' | 'light' | 'dark';
/** The colour of buttons, links and graphs. */
export type Accent = 'indigo' | 'blue' | 'teal' | 'rose' | 'graphite';
export const ACCENTS: { id: Accent; label: string }[] = [{ id: 'indigo', label: 'Indigo' }, { id: 'blue', label: 'Blue' }, { id: 'teal', label: 'Teal' }, { id: 'rose', label: 'Rose' }, { id: 'graphite', label: 'Graphite' }];
export type TextSize = 'small' | 'standard' | 'large' | 'larger';
export type Effects = 'auto' | 'full' | 'light';
/** What suits this phone and nobody's next one, so it stays out of backups. */
export interface Phone { effects: Effects; text: TextSize; /** A short buzz on number keys. Android only. */ buzz: boolean }
export interface PinHash { salt: string; hash: string; rounds: number }
/** Hides the app until the person unlocks it. `after` is how many seconds it can be away before it locks. */
export interface Lock { pin: PinHash | null; passkey: string | null; after: number }

export type Every = 1 | 7 | 14;
export const EVERY: { id: Every; label: string }[] = [{ id: 1, label: 'Daily' }, { id: 7, label: 'Weekly' }, { id: 14, label: 'Every 14 days' }];
/** Cloud Backup on this phone. The code opens the backups, so it never goes into one. */
export interface Cloud {
  code: string; every: Every;
  /** When it was turned on, and when the newest backup was made. */
  since: number; last: number | null;
  /** Fingerprint of what that backup held, to see whether anything has changed. */
  print: string | null;
}

export interface Settings {
  key: 'settings';
  /** Each budget applies from its month until the next one. */
  budgets: FromMonth[];
  cashOpening: Opening | null;
  holdBills: boolean; openToAdd: boolean;
  lastMode: Mode; lastAccount: Record<Exclude<Mode, 'cash'>, string | null>;
  /** Offers past expenses in Quick Add. */
  remember: boolean;
  theme: Theme; accent: Accent; clock: '24' | '12';
  home: HomeRow[]; hero: Hero;
  phone: Phone; lock: Lock | null; cloud: Cloud | null;
  onboarded: boolean; lastBackupAt: number | null;
  trips: Trip[];
  /** `unspentFrom` is the first month whose leftover moves on by itself. */
  unspent: Unspent; unspentFrom: MonthKey | null; leftovers: Leftover[];
  /** The goal that is the Emergency Fund. */
  fundId: string | null;
}

export interface Data {
  settings: Settings; categories: Category[]; accounts: Account[];
  entries: Entry[]; recurring: Recurring[]; goals: Goal[]; flows: Flow[]; people: Person[];
}
