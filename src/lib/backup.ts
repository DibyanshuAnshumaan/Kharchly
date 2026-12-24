import { isISODate } from './dates.ts';
import { defaultSettings } from './defaults.ts';
import { withTime } from './entries.ts';
import { COLORS, type Account, type Category, type Color, type Data, type Entry, type Goal, type Mode, type Recurring, type RepeatUnit } from './types.ts';

export const BACKUP_VERSION = 1;

export const makeBackup = (data: Data, now = new Date()): string =>
  JSON.stringify({ app: 'kharchly', version: BACKUP_VERSION, exportedAt: now.toISOString(), data }, null, 2);

export type ParsedBackup = { ok: true; data: Data; exportedAt: string | null } | { ok: false; error: string };

class Bad extends Error {}
type Obj = Record<string, unknown>;
const obj = (v: unknown, what: string): Obj => { if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Bad(what); return v as Obj; };
const list = (v: unknown, what: string): unknown[] => { if (!Array.isArray(v)) throw new Bad(what); return v; };
const str = (v: unknown, what: string, max = 200): string => { if (typeof v !== 'string') throw new Bad(what); return v.slice(0, max); };
const id = (v: unknown, what: string): string => { const s = str(v, what); if (!s) throw new Bad(what); return s; };
const int = (v: unknown, what: string): number => { if (typeof v !== 'number' || !Number.isSafeInteger(v)) throw new Bad(what); return v; };
const positive = (v: unknown, what: string): number => { const n = int(v, what); if (n <= 0) throw new Bad(what); return n; };
const date = (v: unknown, what: string): string => { if (!isISODate(v)) throw new Bad(what); return v; };
const mode = (v: unknown, what: string): Mode => { if (v !== 'upi' && v !== 'cash' && v !== 'card') throw new Bad(what); return v; };
const color = (v: unknown): Color => ((COLORS as readonly unknown[]).includes(v) ? (v as Color) : 'blue');
const orNull = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const unique = <T extends { id: string }>(items: T[], what: string): T[] => {
  if (new Set(items.map((i) => i.id)).size !== items.length) throw new Bad(what);
  return items;
};

/** Checks every field before anything on the phone is touched. One bad record rejects the whole file. */
export function parseBackup(text: string): ParsedBackup {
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
      return { id: id(c['id'], `category ${i + 1}`), name: id(c['name'], `category ${i + 1}`), icon: str(c['icon'], `category ${i + 1}`), color: color(c['color']), order: int(c['order'], `category ${i + 1}`), archived: c['archived'] === true };
    }), 'categories');
    const accounts = unique(list(d['accounts'], 'accounts').map((v, i): Account => {
      const a = obj(v, `account ${i + 1}`);
      return { id: id(a['id'], `account ${i + 1}`), name: id(a['name'], `account ${i + 1}`), order: int(a['order'], `account ${i + 1}`), archived: a['archived'] === true };
    }), 'accounts');
    const entries = unique(list(d['entries'], 'expenses').map((v, i): Entry => {
      const w = `expense ${i + 1}`; const e = obj(v, w);
      return withTime({ id: id(e['id'], w), amount: positive(e['amount'], w), categoryId: id(e['categoryId'], w), note: str(e['note'], w), mode: mode(e['mode'], w), accountId: orNull(e['accountId']), date: date(e['date'], w), createdAt: int(e['createdAt'], w), recurringId: orNull(e['recurringId']), time: e['time'] });
    }), 'expenses');
    const recurring = unique(list(d['recurring'], 'recurring expenses').map((v, i): Recurring => {
      const w = `recurring expense ${i + 1}`; const r = obj(v, w); const rep = obj(r['repeat'], w);
      if (!['week', 'month', 'year', 'days'].includes(rep['unit'] as string)) throw new Bad(w);
      return {
        id: id(r['id'], w), name: id(r['name'], w), amount: positive(r['amount'], w), categoryId: id(r['categoryId'], w), mode: mode(r['mode'], w), accountId: orNull(r['accountId']),
        start: date(r['start'], w), repeat: { unit: rep['unit'] as RepeatUnit, every: positive(rep['every'], w) }, paused: r['paused'] === true, createdAt: int(r['createdAt'], w),
        processedThrough: r['processedThrough'] == null ? null : date(r['processedThrough'], w),
      };
    }), 'recurring expenses');
    const goals = unique(list(d['goals'], 'goals').map((v, i): Goal => {
      const w = `goal ${i + 1}`; const g = obj(v, w);
      return {
        id: id(g['id'], w), name: id(g['name'], w), target: positive(g['target'], w), icon: str(g['icon'], w), color: color(g['color']), createdAt: int(g['createdAt'], w),
        moves: list(g['moves'], w).map((m) => { const x = obj(m, w); return { id: id(x['id'], w), amount: int(x['amount'], w), date: date(x['date'], w), createdAt: int(x['createdAt'], w) }; }),
      };
    }), 'goals');
    const budgets = list(s['budgets'], 'budget').map((v) => {
      const b = obj(v, 'budget'); const from = str(b['from'], 'budget');
      if (!isISODate(`${from}-01`)) throw new Bad('budget');
      return { from, amount: int(b['amount'], 'budget') };
    });
    return {
      ok: true, exportedAt: orNull(file['exportedAt']),
      data: {
        settings: {
          ...base, budgets, holdBills: s['holdBills'] !== false, openToAdd: s['openToAdd'] === true,
          lastMode: s['lastMode'] === 'cash' || s['lastMode'] === 'card' ? s['lastMode'] : 'upi',
          lastAccount: { upi: orNull(last['upi']), card: orNull(last['card']) }, onboarded: true,
          lastBackupAt: typeof s['lastBackupAt'] === 'number' ? s['lastBackupAt'] : null,
        },
        categories, accounts, entries, recurring, goals,
      },
    };
  } catch (e) {
    if (e instanceof Bad) return { ok: false, error: `This backup is damaged (${e.message}), so nothing was imported. Try another copy.` };
    throw e;
  }
}
