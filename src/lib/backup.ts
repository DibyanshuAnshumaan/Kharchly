import { diffDays, isClockTime, isISODate, LAST_YEAR, todayISO } from './dates.ts';
import { defaultPhone, defaultSettings } from './defaults.ts';
import { cleanHome, HEROES } from './home.ts';
import { later } from './recurring.ts';
import { isCurrency, isRate, isTrip } from './trips.ts';
import { upEntry } from './upgrade.ts';
import { ACCENTS, COLORS, EVERY, FACES, KINDS, MODES, type Account, type AccountKind, type CardInfo, type Category, type Color, type Data, type Entry, type Every, type Flow, type Foreign, type FromMonth, type Goal, type Leftover, type Link, type Mode, type Opening, type Person, type Recurring, type RepeatUnit, type Schedule, type Share, type Trip } from './types.ts';

export const BACKUP_VERSION = 5; // 2 added balances, limits, money in and linked bills. 3 added friends and account types. 4 added what friends paid, and card details. 5 added trips and leftover budget. Older files still import.
/** A file is only marked 5 when an app that knows no more than 4, such as the iPhone app, would drop something from its expenses. It keeps settings it doesn't know. */
const versionOf = ({ entries }: Data): number => (entries.some((e) => e.tripId !== undefined || e.foreign) ? BACKUP_VERSION : 4);

/** The lock, the recovery code, and what suits only this phone stay out of every backup. */
const shared = (data: Data): Data => ({ ...data, settings: { ...data.settings, lock: null, cloud: null, phone: defaultPhone() } });
const file = (data: Data, now: Date) => ({ app: 'kharchly', version: versionOf(data), exportedAt: now.toISOString(), data: shared(data) });
export const makeBackup = (data: Data, now = new Date()): string => JSON.stringify(file(data, now), null, 2);
/** The same for Cloud Backup, along with how often it runs, so a new phone carries on the same way. */
export const makeCloudBackup = (data: Data, every: Every, now = new Date()): string => JSON.stringify({ ...file(data, now), every });
/** Everything worth backing up again for. Leaves out what the app remembers by itself. */
export const contentOf = (data: Data): string => JSON.stringify({ ...shared(data), settings: { ...shared(data).settings, lastBackupAt: null, lastMode: null, lastAccount: null } });

export type ParsedBackup = { ok: true; data: Data; exportedAt: string | null; every: Every | null } | { ok: false; error: string };

class Bad extends Error {}
type Obj = Record<string, unknown>;
const obj = (v: unknown, what: string): Obj => { if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Bad(what); return v as Obj; };
const list = (v: unknown, what: string): unknown[] => { if (!Array.isArray(v)) throw new Bad(what); return v; };
const str = (v: unknown, what: string, max = 200): string => { if (typeof v !== 'string') throw new Bad(what); return v.slice(0, max); };
const id = (v: unknown, what: string): string => { const s = str(v, what); if (!s) throw new Bad(what); return s; };
const int = (v: unknown, what: string): number => { if (typeof v !== 'number' || !Number.isSafeInteger(v)) throw new Bad(what); return v; };
/** Far past anything real. A made-up file with a huge number, or a date far away, would keep the app counting for ever. */
const MOST_REPEAT: Record<RepeatUnit, number> = { days: 3650, week: 520, month: 120, year: 10 }, MOST_BILLS = 20_000;
/** ₹1,000 crore. Everything in a file together has to stay a whole number a phone can count exactly. */
const MOST_MONEY = 1e12, MOST_TOGETHER = 9e15;
const paise = (v: unknown, what: string): number => { const n = int(v, what); if (Math.abs(n) > MOST_MONEY) throw new Bad(what); return n; };
const positive = (v: unknown, what: string): number => { const n = paise(v, what); if (n <= 0) throw new Bad(what); return n; };
const date = (v: unknown, what: string): string => { if (!isISODate(v) || v >= LAST_YEAR) throw new Bad(what); return v; };
const mode = (v: unknown, what: string): Mode => { if (!MODES.some((m) => m.id === v)) throw new Bad(what); return v as Mode; };
const kind = (v: unknown): AccountKind | null => KINDS.find((k) => k.id === v)?.id ?? null;
const color = (v: unknown): Color => ((COLORS as readonly unknown[]).includes(v) ? (v as Color) : 'blue');
const orNull = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const months = (v: unknown, what: string): FromMonth[] => list(v ?? [], what).map((x) => {
  const b = obj(x, what); const from = str(b['from'], what);
  if (!isISODate(`${from}-01`)) throw new Bad(what);
  return { from, amount: paise(b['amount'], what) };
});
const opening = (v: unknown, what: string): Opening | null => {
  if (v == null) return null;
  const o = obj(v, what);
  if (!isClockTime(o['time'])) throw new Bad(what);
  return { amount: paise(o['amount'], what), date: date(o['date'], what), time: o['time'], setAt: int(o['setAt'], what) };
};
const day = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 31 ? v : null);
const card = (v: unknown, what: string): CardInfo | null => { if (v == null) return null; const c = obj(v, what); return { limit: c['limit'] == null ? null : positive(c['limit'], what), statementDay: day(c['statementDay']), dueDay: day(c['dueDay']), ...(FACES.some((f) => f.id === c['look']) ? { look: c['look'] as string } : {}) }; };
const schedule = (v: unknown, what: string): Schedule => { const s = obj(v, what); return { start: date(s['start'], what), processedThrough: s['processedThrough'] == null ? null : date(s['processedThrough'], what) }; };
const link = (v: unknown, what: string): Link | null => { if (v == null) return null; const l = obj(v, what); return { ruleId: id(l['ruleId'], what), due: date(l['due'], what), before: schedule(l['before'], what), after: schedule(l['after'], what) }; };
const shares = (v: unknown, what: string): Share[] => list(v ?? [], what).map((x) => { const s = obj(x, what); return { personId: id(s['personId'], what), amount: positive(s['amount'], what) }; });
const foreign = (v: unknown, what: string): Foreign => { const f = obj(v, what); if (!isCurrency(f['code']) || !isRate(f['rate'])) throw new Bad(what); return { code: f['code'], amount: positive(f['amount'], what), rate: f['rate'] }; };
const month = (v: unknown, what: string): string => { if (typeof v !== 'string' || !isISODate(`${v}-01`) || v >= LAST_YEAR) throw new Bad(what); return v; };
const unique = <T extends { id: string }>(items: T[], what: string): T[] => {
  if (new Set(items.map((i) => i.id)).size !== items.length) throw new Bad(what);
  return items;
};

/** About 150,000 expenses. */
export const MOST_TEXT = 60_000_000, TOO_BIG = 'This file is far too big to be a Kharchly backup.';
/** Checks every field before anything on the phone is touched. One bad record rejects the whole file. */
export function parseBackup(text: string): ParsedBackup {
  if (text.length > MOST_TEXT) return { ok: false, error: TOO_BIG };
  let root: unknown;
  try { root = JSON.parse(text); } catch { return { ok: false, error: "This file isn't a Kharchly backup. Choose the .json file you exported from Settings." }; }
  const file = root as Obj | null;
  if (typeof file !== 'object' || file === null || file['app'] !== 'kharchly') {
    return { ok: false, error: "This file isn't a Kharchly backup. Choose the .json file you exported from Settings." };
  }
  if (typeof file['version'] !== 'number' || file['version'] > BACKUP_VERSION) {
    return { ok: false, error: 'This backup was made by a newer version of Kharchly. Update the app, then try again.' };
  }
  try {
    const d = obj(file['data'], 'data');
    const s = obj(d['settings'], 'settings');
    const base = defaultSettings();
    const last = (typeof s['lastAccount'] === 'object' && s['lastAccount'] !== null ? s['lastAccount'] : {}) as Obj;
    const categories = unique(list(d['categories'], 'categories').map((v, i): Category => {
      const c = obj(v, `category ${i + 1}`);
      return { id: id(c['id'], `category ${i + 1}`), name: id(c['name'], `category ${i + 1}`), icon: str(c['icon'], `category ${i + 1}`), color: color(c['color']), order: int(c['order'], `category ${i + 1}`), archived: c['archived'] === true, limits: months(c['limits'], `category ${i + 1}`) };
    }), 'categories');
    const accounts = unique(list(d['accounts'], 'accounts').map((v, i): Account => {
      const a = obj(v, `account ${i + 1}`);
      return { id: id(a['id'], `account ${i + 1}`), name: id(a['name'], `account ${i + 1}`), kind: kind(a['kind']), order: int(a['order'], `account ${i + 1}`), archived: a['archived'] === true, opening: opening(a['opening'], `account ${i + 1}`), card: card(a['card'], `account ${i + 1}`) };
    }), 'accounts');
    const trips = unique(list(s['trips'] ?? [], 'trips').map((v, i): Trip => {
      const w = `trip ${i + 1}`; const t = obj(v, w), money = isCurrency(t['code']) && isRate(t['rate']);
      const trip: Trip = { id: id(t['id'], w), name: id(t['name'], w), start: date(t['start'], w), end: t['end'] == null ? null : date(t['end'], w), budget: t['budget'] == null ? null : positive(t['budget'], w), apart: t['apart'] !== false, code: money ? t['code'] as string : null, rate: money ? t['rate'] as number : null, createdAt: int(t['createdAt'], w) };
      if (!isTrip(trip)) throw new Bad(w);
      return trip;
    }), 'trips');
    const known = new Set(trips.map((t) => t.id));
    const entries = unique(list(d['entries'], 'expenses').map((v, i): Entry => {
      const w = `expense ${i + 1}`; const e = obj(v, w);
      return upEntry({ id: id(e['id'], w), amount: positive(e['amount'], w), categoryId: id(e['categoryId'], w), note: str(e['note'], w), mode: mode(e['mode'], w), accountId: orNull(e['accountId']), date: date(e['date'], w), createdAt: int(e['createdAt'], w), recurringId: orNull(e['recurringId']), time: (e['time'] === null || isClockTime(e['time']) ? e['time'] : undefined) as string | null, link: link(e['link'], w), shares: orNull(e['paidBy']) ? [] : shares(e['shares'], w), paidBy: orNull(e['paidBy']),
        ...(typeof e['tripId'] === 'string' && known.has(e['tripId']) ? { tripId: e['tripId'] } : {}), ...(e['foreign'] == null ? {} : { foreign: foreign(e['foreign'], w) }) });
    }), 'expenses');
    const recurring = unique(list(d['recurring'], 'recurring expenses').map((v, i): Recurring => {
      const w = `recurring expense ${i + 1}`; const r = obj(v, w); const rep = obj(r['repeat'], w);
      const every = positive(rep['every'], w);
      if (!Object.hasOwn(MOST_REPEAT, rep['unit'] as string) || every > MOST_REPEAT[rep['unit'] as RepeatUnit]) throw new Bad(w);
      return {
        id: id(r['id'], w), name: id(r['name'], w), amount: positive(r['amount'], w), categoryId: id(r['categoryId'], w), mode: mode(r['mode'], w), accountId: orNull(r['accountId']),
        start: date(r['start'], w), repeat: { unit: rep['unit'] as RepeatUnit, every }, paused: r['paused'] === true, auto: r['auto'] !== false, createdAt: int(r['createdAt'], w),
        processedThrough: r['processedThrough'] == null ? null : date(r['processedThrough'], w),
      };
    }), 'recurring expenses');
    const goals = unique(list(d['goals'], 'goals').map((v, i): Goal => {
      const w = `goal ${i + 1}`; const g = obj(v, w);
      return {
        id: id(g['id'], w), name: id(g['name'], w), target: positive(g['target'], w), icon: str(g['icon'], w), color: color(g['color']), createdAt: int(g['createdAt'], w),
        moves: list(g['moves'], w).map((m) => { const x = obj(m, w); return { id: id(x['id'], w), amount: paise(x['amount'], w), date: date(x['date'], w), createdAt: int(x['createdAt'], w) }; }),
      };
    }), 'goals');
    const flows = unique(list(d['flows'] ?? [], 'money in').map((v, i): Flow => {
      const w = `money in ${i + 1}`; const f = obj(v, w);
      if (!orNull(f['to']) && !(orNull(f['from']) && orNull(f['personId']))) throw new Bad(w); // only money for a friend leaves for good
      return { id: id(f['id'], w), amount: positive(f['amount'], w), from: orNull(f['from']), to: orNull(f['to']), note: str(f['note'], w), date: date(f['date'], w), time: isClockTime(f['time']) ? f['time'] : null, createdAt: int(f['createdAt'], w), personId: orNull(f['personId']) };
    }), 'money in');
    const people = unique(list(d['people'] ?? [], 'friends').map((v, i): Person => {
      const w = `friend ${i + 1}`; const p = obj(v, w);
      return { id: id(p['id'], w), name: id(p['name'], w), createdAt: int(p['createdAt'], w), archived: p['archived'] === true };
    }), 'friends');
    const budgets = months(s['budgets'], 'budget');
    const leftovers = [...new Map(list(s['leftovers'] ?? [], 'leftover budget').map((v): [string, Leftover] => { const l = obj(v, 'leftover budget'), m = month(l['month'], 'leftover budget'); return [m, { month: m, to: l['to'] === 'next' || l['to'] === 'fund' ? l['to'] : 'none' }]; })).values()];
    // Real bills left alone for years come to a few hundred. Millions would fill the phone.
    const now = todayISO();
    const coming = recurring.reduce((n, r) => (r.paused ? n : n + Math.max(0, diffDays(later(r.processedThrough, r.start), now)) / (r.repeat.every * { days: 1, week: 7, month: 28, year: 365 }[r.repeat.unit])), 0);
    if (coming > MOST_BILLS) throw new Bad('recurring expenses');
    const together = [...entries, ...flows, ...entries.flatMap((e) => e.shares), ...goals.flatMap((g) => g.moves)].reduce((n, x) => n + Math.abs(x.amount), 0);
    if (together > MOST_TOGETHER) throw new Bad('amounts');
    return {
      ok: true, exportedAt: orNull(file['exportedAt']), every: EVERY.find((e) => e.id === file['every'])?.id ?? null,
      data: {
        settings: {
          ...base, budgets, cashOpening: opening(s['cashOpening'], 'cash balance'), holdBills: s['holdBills'] !== false, openToAdd: s['openToAdd'] === true,
          lastMode: MODES.find((m) => m.id === s['lastMode'])?.id ?? 'upi',
          lastAccount: { upi: orNull(last['upi']), card: orNull(last['card']), credit: orNull(last['credit']), net: orNull(last['net']) },
          remember: s['remember'] !== false, accent: ACCENTS.find((a) => a.id === s['accent'])?.id ?? 'indigo', clock: s['clock'] === '12' ? '12' : '24', home: cleanHome(s['home']), hero: HEROES.find((h) => h.id === s['hero'])?.id ?? 'safe',
          theme: s['theme'] === 'light' || s['theme'] === 'dark' ? s['theme'] : 'system', onboarded: true,
          lastBackupAt: typeof s['lastBackupAt'] === 'number' ? s['lastBackupAt'] : null,
          trips, leftovers, unspent: s['unspent'] === 'next' || s['unspent'] === 'off' ? s['unspent'] : 'ask', unspentFrom: s['unspentFrom'] == null ? null : month(s['unspentFrom'], 'leftover budget'), fundId: goals.some((g) => g.id === s['fundId']) ? s['fundId'] as string : null,
        },
        categories, accounts, entries, recurring, goals, flows, people,
      },
    };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, error: `This backup is damaged (${e.message}), so nothing was imported. Try another copy.` };
    throw e;
  }
}
