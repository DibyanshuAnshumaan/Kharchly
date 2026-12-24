import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as D from '../src/lib/dates.ts';
import * as M from '../src/lib/money.ts';
import * as R from '../src/lib/recurring.ts';
import * as B from '../src/lib/budget.ts';
import { makeBackup, parseBackup } from '../src/lib/backup.ts';
import { newestFirst, withTime } from '../src/lib/entries.ts';
import { emptyData } from '../src/lib/defaults.ts';
import type { Entry, Recurring, RepeatUnit } from '../src/lib/types.ts';

const rs = (n: number) => Math.round(n * 100);
let seq = 0;
const entry = (amount: number, date: string, categoryId = 'food'): Entry =>
  ({ id: `e${++seq}`, amount: rs(amount), categoryId, note: '', mode: 'upi', accountId: null, date, createdAt: seq, recurringId: null, time: null });
const rule = (start: string, unit: RepeatUnit, every = 1, amount = 8000, over: Partial<Recurring> = {}): Recurring =>
  ({ id: `r${++seq}`, name: 'Rent', amount: rs(amount), categoryId: 'rent', mode: 'upi', accountId: null, start, repeat: { unit, every }, paused: false, createdAt: seq, processedThrough: null, ...over });

// ---------- money ----------
test('Indian number format', () => {
  const cases: [number, string][] = [[0, '₹0'], [7, '₹7'], [999, '₹999'], [1000, '₹1,000'], [99999, '₹99,999'], [123456, '₹1,23,456'], [1234567, '₹12,34,567'], [99999999, '₹9,99,99,999'], [49.5, '₹49.50'], [0.05, '₹0.05'], [-500, '−₹500']];
  for (const [n, want] of cases) assert.equal(M.formatINR(rs(n)), want);
});
test('format agrees with the built-in en-IN formatter over 5,000 amounts', () => {
  for (let i = 0; i < 5000; i++) {
    const paise = Math.floor(Math.random() * 10 ** (1 + (i % 11)));
    const whole = paise % 100 === 0;
    const intl = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(paise / 100);
    assert.equal(M.formatINR(paise), intl);
  }
});
test('number pad', () => {
  const type = (keys: string) => [...keys].reduce((raw, k) => M.pressKey(raw, k === '<' ? 'back' : (k as M.PadKey)), '');
  assert.equal(type('250'), '250');
  assert.equal(type('007'), '7');
  assert.equal(type('.5'), '0.5');
  assert.equal(type('1.2.3'), '1.23');
  assert.equal(type('1.239'), '1.23');
  assert.equal(type('123456789'), '12345678');
  assert.equal(type('12345678.99'), '12345678.99');
  assert.equal(type('12<<<'), '');
  assert.equal(type('.<'), '');
  assert.equal(M.typedToPaise('0.29'), 29);
  assert.equal(M.typedToPaise('1.5'), 150);
  assert.equal(M.typedToPaise('12.'), 1200);
  assert.equal(M.typedToPaise(''), 0);
  assert.equal(M.formatTyped('123456.'), '1,23,456.');
  assert.equal(M.paiseToTyped(4950), '49.50');
  assert.equal(M.cleanTyped('₹1,23,456.789'), '123456.78');
});

// ---------- dates ----------
test('days left counts today', () => {
  assert.equal(D.daysLeftInMonth('2026-12-25'), 7);
  assert.equal(D.daysLeftInMonth('2026-12-31'), 1);
  assert.equal(D.daysLeftInMonth('2026-12-01'), 31);
  assert.equal(D.daysLeftInMonth('2027-02-01'), 28);
  assert.equal(D.daysLeftInMonth('2028-02-01'), 29);
});
test('today uses the local calendar, including just after midnight', () => {
  assert.equal(D.todayISO(new Date(2026, 11, 25, 0, 5)), '2026-12-25');
  assert.equal(D.todayISO(new Date(2026, 11, 31, 23, 59)), '2026-12-31');
});
test('date validity and labels', () => {
  assert.ok(D.isISODate('2028-02-29'));
  for (const bad of ['2027-02-29', '2026-13-01', '2026-04-31', '26-1-1', '', null, 5]) assert.ok(!D.isISODate(bad));
  assert.equal(D.dayLabel('2026-12-25', '2026-12-25'), 'Today');
  assert.equal(D.dayLabel('2026-12-31', '2027-01-01'), 'Yesterday');
  assert.equal(D.dayLabel('2026-12-23', '2026-12-25'), 'Wed 23 Dec');
  assert.equal(D.dayLabel('2025-12-23', '2026-12-25'), 'Tue 23 Dec 2025');
  assert.equal(D.nearDate('2027-01-09', '2026-12-25'), '9 Jan');
  assert.equal(D.nearDate('2027-12-25', '2026-12-25'), '25 Dec 2027');
  assert.equal(D.shiftMonth('2026-01', -1), '2025-12');
  assert.equal(D.shiftMonth('2026-12', 1), '2027-01');
});

// ---------- recurring ----------
test('a bill on the 31st uses the last day of short months, then returns to the 31st', () => {
  assert.deepEqual(R.dueBetween(rule('2026-12-31', 'month'), null, '2027-06-30'),
    ['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30']);
});
test('29 February repeats on the 28th in ordinary years', () => {
  assert.deepEqual(R.dueBetween(rule('2028-02-29', 'year'), null, '2032-12-31'), ['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29']);
});
test('28-day recharge, 84-day recharge and weekly', () => {
  assert.deepEqual(R.dueBetween(rule('2026-12-10', 'days', 28), null, '2027-03-10'), ['2026-12-10', '2027-01-07', '2027-02-04', '2027-03-04']);
  assert.deepEqual(R.dueBetween(rule('2026-12-10', 'days', 84), null, '2027-06-01'), ['2026-12-10', '2027-03-04', '2027-05-27']);
  assert.deepEqual(R.dueBetween(rule('2026-12-25', 'week'), null, '2027-01-08'), ['2026-12-25', '2027-01-01', '2027-01-08']);
});
test('bills missed while the app was closed are added once, on their own dates', () => {
  const r = rule('2026-09-05', 'month', 1, 8000, { processedThrough: '2026-09-20' });
  const first = R.catchUp([r], '2026-12-25');
  assert.deepEqual(first.entries.map((e) => e.date), ['2026-10-05', '2026-11-05', '2026-12-05']);
  assert.equal(new Set(first.entries.map((e) => e.id)).size, 3);
  assert.equal(first.rules[0]!.processedThrough, '2026-12-25');
  assert.equal(R.catchUp(first.rules, '2026-12-25').entries.length, 0);
  assert.equal(R.catchUp(first.rules, '2027-01-04').entries.length, 0);
  assert.deepEqual(R.catchUp(first.rules, '2027-01-05').entries.map((e) => e.date), ['2027-01-05']);
});
test('due today is added today; due tomorrow is not', () => {
  assert.equal(R.catchUp([rule('2026-12-25', 'month')], '2026-12-25').entries.length, 1);
  assert.equal(R.catchUp([rule('2026-12-26', 'month')], '2026-12-25').entries.length, 0);
});
test('opening daily and opening once a year add exactly the same bills', () => {
  for (const make of [() => rule('2026-01-31', 'month'), () => rule('2026-01-03', 'days', 28), () => rule('2026-01-01', 'week'), () => rule('2026-02-10', 'days', 1)]) {
    const base = make();
    let live = base; const daily: string[] = [];
    for (let d = '2026-01-01'; d <= '2026-12-31'; d = D.addDays(d, 1)) {
      const out = R.catchUp([live], d); daily.push(...out.entries.map((e) => e.id)); live = out.rules[0] ?? live;
    }
    assert.deepEqual(daily, R.catchUp([base], '2026-12-31').entries.map((e) => e.id));
  }
});
test('paused bills are not added, and resuming skips what was missed', () => {
  const p = rule('2026-09-05', 'month', 1, 8000, { paused: true, processedThrough: '2026-09-05' });
  assert.equal(R.catchUp([p], '2026-12-25').entries.length, 0);
  const back = R.resume(p, '2026-12-25');
  assert.equal(R.catchUp([back], '2026-12-25').entries.length, 0);
  assert.equal(R.nextDue(back, '2026-12-25'), '2027-01-05');
  assert.equal(R.catchUp([R.resume(p, '2026-12-05')], '2026-12-05').entries.length, 1);
});
test('moving a due date after it was paid does not charge the same month twice', () => {
  const paid = R.catchUp([rule('2026-12-01', 'month')], '2026-12-25').rules[0]!;
  const moved = { ...paid, start: '2026-12-05' };
  assert.equal(R.catchUp([moved], '2026-12-25').entries.length, 0);
  assert.deepEqual(R.catchUp([moved], '2027-01-05').entries.map((e) => e.date), ['2027-01-05']);
});

// ---------- budget ----------
test('safe to spend follows the formula', () => {
  const s = B.safeToSpend(rs(30000), [entry(23000, '2026-12-10')], [], '2026-12-25', true);
  assert.deepEqual([s.budgetLeft, s.daysLeft, s.perDay], [rs(7000), 7, rs(1000)]);
});
test('bills still due this month are held back, or not when switched off', () => {
  const rules = [rule('2026-11-28', 'month', 1, 8000, { processedThrough: '2026-12-22' })];
  const on = B.safeToSpend(rs(20000), [], rules, '2026-12-22', true);
  assert.deepEqual([on.daysLeft, on.held, on.perDay], [10, rs(8000), rs(1200)]);
  assert.equal(B.safeToSpend(rs(20000), [], rules, '2026-12-22', false).perDay, rs(2000));
});
test('a bill is never counted as both spent and still due', () => {
  const r = rule('2026-12-05', 'week', 1, 100);
  const run = R.catchUp([r], '2026-12-19');
  const s = B.safeToSpend(rs(1000), run.entries, run.rules, '2026-12-19', true);
  assert.equal(s.spent, rs(300)); // 5, 12, 19 Dec
  assert.deepEqual(s.bills.map((b) => b.date), ['2026-12-26']);
  assert.equal(s.available, rs(600));
});
test('next month\'s bills, paused bills and other months\' spending are left out', () => {
  const rules = [rule('2027-01-01', 'month'), rule('2026-12-30', 'month', 1, 500, { paused: true })];
  const s = B.safeToSpend(rs(10000), [entry(4000, '2026-11-30'), entry(1000, '2026-12-01'), entry(700, '2027-01-01')], rules, '2026-12-25', true);
  assert.deepEqual([s.spent, s.held], [rs(1000), 0]);
});
test('last day, over budget, and rounding', () => {
  assert.equal(B.safeToSpend(rs(1000), [entry(400, '2026-12-02')], [], '2026-12-31', true).perDay, rs(600));
  const over = B.safeToSpend(rs(1000), [entry(1500, '2026-12-02')], [], '2026-12-25', true);
  assert.deepEqual([over.perDay, over.budgetLeft], [0, rs(-500)]);
  assert.equal(B.safeToSpend(rs(1000), [], [], '2026-12-25', true).perDay, rs(142)); // 142.857 rounds down
});
test('a new budget leaves earlier months alone', () => {
  let b = B.withBudget([], '2026-10', rs(20000));
  b = B.withBudget(b, '2026-12', rs(30000));
  b = B.withBudget(b, '2026-12', rs(25000));
  assert.equal(b.length, 2);
  assert.deepEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-05'].map((m) => B.budgetFor(b, m)), [null, rs(20000), rs(20000), rs(25000), rs(25000)]);
});
test('category totals add up to the month total', () => {
  const es = [entry(10.1, '2026-12-01'), entry(20.2, '2026-12-02', 'rent'), entry(0.3, '2026-12-03')];
  const cats = B.byCategory(es);
  assert.deepEqual(cats, [{ categoryId: 'rent', amount: 2020 }, { categoryId: 'food', amount: 1040 }]);
  assert.equal(B.total(cats), B.total(es));
});

// ---------- time ----------
test('clock time is 24-hour and local', () => {
  assert.equal(D.clockTime(new Date(2026, 11, 25, 4, 8)), '04:08');
  assert.equal(D.clockTime(new Date(2026, 11, 25, 23, 59)), '23:59');
  for (const good of ['00:00', '09:30', '23:59']) assert.ok(D.isClockTime(good));
  for (const bad of ['24:00', '9:30', '12:60', '', null, 5]) assert.ok(!D.isClockTime(bad));
});
test('latest first: by day, then time, with untimed expenses last in their day', () => {
  const at = (date: string, time: string | null, createdAt: number): Entry => ({ ...entry(1, date), time, createdAt });
  const list = [at('2026-12-24', '23:00', 9), at('2026-12-25', null, 8), at('2026-12-25', '09:15', 1), at('2026-12-25', '18:40', 2), at('2026-12-25', '09:15', 3)];
  assert.deepEqual(newestFirst(list).map((e) => [e.date.slice(8), e.time, e.createdAt]), [['25', '18:40', 2], ['25', '09:15', 3], ['25', '09:15', 1], ['25', null, 8], ['24', '23:00', 9]]);
});
test('expenses from older versions get the time they were logged, when that is known', () => {
  const { time: _, ...old } = { ...entry(5, '2026-12-25'), createdAt: new Date(2026, 11, 25, 4, 48).getTime() };
  assert.equal(withTime(old).time, '04:48');
  assert.equal(withTime({ ...old, date: '2026-12-20' }).time, null); // logged later for an earlier day
  assert.equal(withTime({ ...old, recurringId: 'r' }).time, null);
  assert.equal(withTime({ ...old, time: '10:00' }).time, '10:00');
  assert.equal(withTime({ ...old, time: null }).time, null);
});
test('recurring expenses are added without a time', () => {
  assert.equal(R.catchUp([rule('2026-12-25', 'month')], '2026-12-25').entries[0]!.time, null);
});

// ---------- backup ----------
test('a backup made before 1.2.0 still imports', () => {
  const e = { ...entry(5, '2026-12-25'), createdAt: new Date(2026, 11, 25, 7, 5).getTime() };
  const file = JSON.parse(makeBackup({ ...emptyData(), entries: [e] })); delete file.data.entries[0].time;
  const back = parseBackup(JSON.stringify(file));
  assert.ok(back.ok); assert.equal(back.data.entries[0]!.time, '07:05');
});
test('backup round trip keeps everything', () => {
  const data = emptyData();
  data.settings.onboarded = true;
  data.settings.budgets = [{ from: '2026-12', amount: rs(30000) }];
  data.accounts = [{ id: 'a1', name: 'Savings "main" 🏦', order: 0, archived: false }];
  data.entries = [entry(49.5, '2026-12-25')];
  data.recurring = [rule('2026-12-31', 'days', 28, 299)];
  data.goals = [{ id: 'g', name: 'Laptop', target: rs(60000), icon: 'laptop', color: 'blue', createdAt: 1, moves: [{ id: 'm', amount: rs(500), date: '2026-12-25', createdAt: 2 }] }];
  const back = parseBackup(makeBackup(data));
  assert.ok(back.ok);
  assert.deepEqual(back.data, data);
});
test('bad backups are refused with a reason', () => {
  const good = JSON.parse(makeBackup({ ...emptyData(), entries: [entry(5, '2026-12-25')] }));
  const breakIt = (f: (g: any) => void) => { const g = structuredClone(good); f(g); return parseBackup(JSON.stringify(g)); };
  for (const r of [
    parseBackup('hello'), parseBackup('null'), parseBackup('[]'), parseBackup('{"app":"other"}'),
    breakIt((g) => { g.version = 99; }), breakIt((g) => { delete g.data.entries; }), breakIt((g) => { g.data.entries[0].amount = '5'; }),
    breakIt((g) => { g.data.entries[0].amount = -5; }), breakIt((g) => { g.data.entries[0].date = '2026-02-30'; }), breakIt((g) => { g.data.entries.push(g.data.entries[0]); }),
  ]) { assert.ok(!r.ok); assert.ok(r.error.length > 20); }
});
