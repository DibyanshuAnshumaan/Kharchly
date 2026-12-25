import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as D from '../src/lib/dates.ts';
import * as M from '../src/lib/money.ts';
import * as R from '../src/lib/recurring.ts';
import * as B from '../src/lib/budget.ts';
import { makeBackup, parseBackup } from '../src/lib/backup.ts';
import * as I from '../src/lib/insights.ts';
import * as P from '../src/lib/people.ts';
import * as T from '../src/lib/types.ts';
import * as Bill from '../src/lib/bills.ts';
import * as Bal from '../src/lib/balance.ts';
import { upEntry, upRecurring } from '../src/lib/upgrade.ts';
import { newestFirst, withTime } from '../src/lib/entries.ts';
import { emptyData } from '../src/lib/defaults.ts';
import type { Entry, Recurring, RepeatUnit } from '../src/lib/types.ts';

const rs = (n: number) => Math.round(n * 100);
let seq = 0;
const entry = (amount: number, date: string, categoryId = 'food'): Entry =>
  ({ id: `e${++seq}`, amount: rs(amount), categoryId, note: '', mode: 'upi', accountId: null, date, createdAt: seq, recurringId: null, time: null, link: null, shares: [], paidBy: null });
const rule = (start: string, unit: RepeatUnit, every = 1, amount = 8000, over: Partial<Recurring> = {}): Recurring =>
  ({ id: `r${++seq}`, name: 'Rent', amount: rs(amount), categoryId: 'rent', mode: 'upi', accountId: null, start, repeat: { unit, every }, paused: false, auto: true, createdAt: seq, processedThrough: null, ...over });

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

// ---------- balances ----------
const held = (amount: number, date = '2026-12-01', time = '08:00', setAt = 0) => ({ amount: rs(amount), date, time, setAt });
test('a balance follows spending, money in and moves, and nothing else', () => {
  const d = emptyData();
  d.accounts = [{ id: 'a', name: 'A', order: 0, archived: false, kind: null, opening: held(5000), card: null }, { id: 'b', name: 'B', order: 1, archived: false, kind: null, opening: null, card: null }];
  d.settings.cashOpening = held(300);
  const e = (amount: number, mode: 'upi' | 'cash' | 'card', accountId: string | null): Entry => ({ ...entry(amount, '2026-12-10'), mode, accountId });
  d.entries = [e(450.5, 'upi', 'a'), e(99, 'card', 'a'), e(120, 'cash', null), e(70, 'upi', 'b'), e(1000, 'upi', null)];
  const flow = (amount: number, from: string | null, to: string) => ({ id: `f${++seq}`, amount: rs(amount), from, to, note: '', date: '2026-12-11', time: null, createdAt: seq, personId: null });
  d.flows = [flow(8000, null, 'a'), flow(2000, 'a', 'cash')];
  assert.equal(Bal.balanceOf('a', d), rs(5000 - 450.5 - 99 + 8000 - 2000));
  assert.equal(Bal.balanceOf('cash', d), rs(300 - 120 + 2000));
  assert.equal(Bal.balanceOf('b', d), null); // never entered
  assert.equal(B.total(B.inMonth(d.entries, '2026-12')), rs(1739.5)); // money in and moves are not spending
  assert.deepEqual(Bal.activityOf('cash', d).map((x) => (x.kind === 'flow' ? x.change : x.kind === 'expense' ? -x.entry.amount : 'set')), [rs(2000), rs(-120), 'set']);
});
test('a balance already includes whatever happened before it was entered', () => {
  const d = emptyData(); d.settings.cashOpening = held(1000, '2026-12-25', '10:00', 500);
  const cash = (amount: number, date: string, time: string | null, createdAt: number): Entry => ({ ...entry(amount, date), mode: 'cash', time, createdAt });
  const after = (e: Entry) => Bal.balanceOf('cash', { ...d, entries: [e] })! / 100;
  assert.equal(after(cash(50, '2026-12-20', '12:00', 900)), 1000); // last week's, logged late
  assert.equal(after(cash(50, '2026-12-25', '09:30', 900)), 1000); // this morning's, logged late
  assert.equal(after(cash(50, '2026-12-25', '10:00', 400)), 1000); // same minute, logged before
  assert.equal(after(cash(50, '2026-12-25', '10:00', 600)), 950); // same minute, logged after
  assert.equal(after(cash(50, '2026-12-25', '18:00', 900)), 950);
  assert.equal(after(cash(50, '2026-12-26', null, 900)), 950); // added by a recurring expense
  assert.equal(after(cash(50, '2026-12-25', null, 400)), 1000);
});

// ---------- category limits ----------
test('limits: near at 80%, over past 100%, and earlier months keep their own', () => {
  const cats = emptyData().categories; const food = cats[0]!, travel = cats[1]!, rent = cats[2]!;
  food.limits = [{ from: '2026-11', amount: rs(1000) }, { from: '2026-12', amount: rs(2000) }]; travel.limits = [{ from: '2026-12', amount: rs(500) }]; rent.limits = [{ from: '2026-11', amount: rs(8000) }, { from: '2026-12', amount: 0 }];
  const es = [entry(1599.99, '2026-12-02'), entry(500, '2026-12-03', 'travel'), entry(1200, '2026-11-20')];
  const at = (m: string, list = es) => B.limitsIn(cats, list, m).map((l) => [l.category.id, l.percent, l.state, l.left]);
  assert.deepEqual(at('2026-12'), [['travel', 100, 'near', 0], ['food', 79, 'fine', rs(400.01)]]);
  assert.deepEqual(at('2026-12', [...es, entry(0.01, '2026-12-04')])[1], ['food', 80, 'near', rs(400)]);
  assert.deepEqual(at('2026-12', [...es, entry(0.01, '2026-12-04', 'travel')])[0], ['travel', 100, 'over', -1]);
  assert.deepEqual(at('2026-11'), [['food', 120, 'over', rs(-200)], ['rent', 0, 'fine', rs(8000)]]);
});

test('a limit is mentioned on passing 80% and whenever it is over', () => {
  const cats = emptyData().categories; cats[0]!.limits = [{ from: '2026-12', amount: rs(1000) }];
  const say = (had: number, add: number, cat = 'food') => { const was = [entry(had, '2026-12-01')]; return B.limitToMention(cats, cat, was, [...was, entry(add, '2026-12-02', cat)], '2026-12')?.state ?? null; };
  assert.deepEqual([say(500, 200), say(500, 300), say(850, 50), say(850, 200), say(1100, 10), say(1100, 10, 'travel')], [null, 'near', null, 'over', 'over', null]);
});

// ---------- bills ----------
const draft = (amount: number, date: string, note = '', categoryId = 'rent') => ({ amount: rs(amount), categoryId, note, mode: 'upi' as const, accountId: null, date, time: '09:00', shares: [], paidBy: null });
const fresh = { id: 'new', createdAt: 1 };
const run = (rules: Recurring[], today: string) => { const c = R.catchUp(rules, today); return { entries: c.entries, recurring: rules.map((r) => c.rules.find((x) => x.id === r.id) ?? r) }; };
test('paying rent early: not added again, and next month keeps its date', () => {
  const all = run([rule('2026-12-05', 'month')], '2026-12-30');
  const p = Bill.planExpense(draft(8000, '2026-12-30', 'Rent'), null, all.recurring[0]!.id, all, fresh);
  assert.deepEqual([p.drop, p.entry.link!.due, p.entry.recurringId], [[], '2027-01-05', all.recurring[0]!.id]);
  assert.equal(R.catchUp(p.rules, '2027-01-20').entries.length, 0);
  assert.deepEqual(R.catchUp(p.rules, '2027-02-05').entries.map((e) => e.date), ['2027-02-05']);
});
test('a payment just after the app added the bill takes its place', () => {
  const all = run([rule('2026-12-05', 'month')], '2026-12-06');
  const p = Bill.planExpense(draft(8200, '2026-12-06'), null, all.recurring[0]!.id, all, fresh);
  assert.deepEqual(p.drop, [all.entries[0]!.id]);
  assert.equal(Bill.nextOpen(p.rules[0]!), '2027-01-05');
  // editing that payment later must not move the bill again
  const later = { entries: [p.entry], recurring: p.rules };
  const edited = Bill.planExpense(draft(8200, '2026-12-07', 'fixed note'), p.entry, p.entry.link!.ruleId, later, fresh);
  assert.deepEqual([edited.drop, Bill.nextOpen(edited.rules[0]!), edited.entry.link!.due], [[], '2027-01-05', '2026-12-05']);
});
test('a 28-day recharge counts from the day it was paid, early or late', () => {
  const early = run([rule('2026-11-27', 'days', 28, 299)], '2026-12-20'); // due 25 Dec
  const p = Bill.planExpense(draft(299, '2026-12-20'), null, early.recurring[0]!.id, early, fresh);
  assert.equal(Bill.nextOpen(p.rules[0]!), '2027-01-17');
  const late = run([rule('2026-11-27', 'days', 28, 299)], '2026-12-27'); // added by itself on the 25th
  const q = Bill.planExpense(draft(349, '2026-12-27'), null, late.recurring[0]!.id, late, fresh);
  assert.deepEqual([q.drop.length, Bill.nextOpen(q.rules[0]!)], [1, '2027-01-24']);
  // correcting the date moves the next one with it
  const moved = Bill.planExpense(draft(349, '2026-12-26'), q.entry, q.entry.link!.ruleId, { entries: [q.entry], recurring: q.rules }, fresh);
  assert.equal(Bill.nextOpen(moved.rules[0]!), '2027-01-23');
});
test('unlinking or deleting a payment puts the bill back, even some days later', () => {
  const all = run([rule('2026-11-27', 'days', 28, 299)], '2026-12-20'); const before = all.recurring[0]!;
  const p = Bill.planExpense(draft(299, '2026-12-20'), null, before.id, all, fresh);
  assert.equal(Bill.nextOpen(Bill.unpay(p.rules[0]!, p.entry.link!)), '2026-12-25');
  const days = R.catchUp(p.rules, '2026-12-23').rules[0]!; // the app was opened in between
  assert.equal(Bill.nextOpen(Bill.unpay(days, p.entry.link!)), '2026-12-25');
  const gone = Bill.planExpense(draft(299, '2026-12-20'), p.entry, null, { entries: [p.entry], recurring: p.rules }, fresh);
  assert.deepEqual([gone.entry.link, gone.entry.recurringId, Bill.nextOpen(gone.rules[0]!)], [null, null, '2026-12-25']);
  // once the next one has been added, the old payment no longer moves the bill
  const after = R.catchUp(p.rules, '2027-01-18').rules[0]!;
  assert.deepEqual(Bill.unpay(after, p.entry.link!), after);
});
test('skipping leaves out one due date only', () => {
  const r = run([rule('2026-12-05', 'month')], '2026-12-25').recurring[0]!;
  assert.deepEqual(R.catchUp([Bill.skip(r)], '2027-03-05').entries.map((e) => e.date), ['2027-02-05', '2027-03-05']);
  const recharge = run([rule('2026-12-10', 'days', 28)], '2026-12-25').recurring[0]!;
  assert.equal(Bill.nextOpen(Bill.skip(recharge)), '2027-02-04');
});
test('a bill that waits is never added by itself and stays due until paid', () => {
  const r = rule('2026-12-05', 'month', 1, 8000, { auto: false, processedThrough: '2026-12-04' });
  assert.equal(R.catchUp([r], '2027-01-10').entries.length, 0);
  assert.deepEqual(Bill.billsDue([r], '2026-12-25', '2026-12-31').map((b) => [b.date, b.overdue, b.more]), [['2026-12-05', true, 0]]);
  assert.equal(B.safeToSpend(rs(20000), [], [r], '2026-12-25', true).held, rs(8000));
  const p = Bill.planExpense(draft(8000, '2026-12-25'), null, r.id, { entries: [], recurring: [r] }, fresh);
  assert.equal(Bill.nextOpen(p.rules[0]!), '2027-01-05');
  assert.equal(Bill.billsDue(p.rules, '2026-12-25', '2026-12-31').length, 0);
  assert.equal(Bill.nextOpen(Bill.unpay(p.rules[0]!, p.entry.link!)), '2026-12-05');
});
test('a bill that waits, set up with an old first date, has one payment open', () => {
  const r = Bill.settleOld(rule('2026-01-05', 'month', 1, 8000, { auto: false }), '2026-12-25');
  assert.deepEqual(Bill.billsDue([r], '2026-12-25', '2026-12-31').map((b) => [b.date, b.more]), [['2026-12-05', 0]]);
  const soon = rule('2027-01-05', 'month', 1, 8000, { auto: false }); assert.equal(Bill.settleOld(soon, '2026-12-25'), soon);
});
test('suggestions: right bill, near its date, and nothing for ordinary expenses', () => {
  const all = run([rule('2026-12-05', 'month'), rule('2026-11-30', 'days', 28, 299, { name: 'Mobile recharge', categoryId: 'bills' }), rule('2026-12-01', 'month', 1, 120, { name: 'Tiffin', categoryId: 'food', paused: true })], '2026-12-25');
  const s = (amount: number, date: string, note: string, cat: string) => { const x = Bill.suggest(draft(amount, date, note, cat), all); return x && [x.rule.name, x.target.due]; };
  assert.deepEqual(s(299, '2026-12-25', '', 'bills'), ['Mobile recharge', '2026-12-28']);
  assert.deepEqual(s(349, '2026-12-25', 'recharge', 'shopping'), ['Mobile recharge', '2026-12-28']);
  assert.deepEqual(s(8500, '2026-12-28', 'January rent', 'rent'), ['Rent', '2027-01-05']);
  assert.equal(s(500, '2026-12-25', 'Rental bike', 'travel'), null);
  assert.equal(s(20, '2026-12-25', 'Recharge', 'bills'), null); // far from the bill's amount
  assert.equal(s(0, '2026-12-25', 'Rent', 'rent'), null);
  assert.equal(s(120, '2026-12-25', 'Tiffin', 'food'), null); // paused
  assert.equal(s(8000, '2026-10-01', 'Rent', 'rent'), null); // an old payment, not this bill
  assert.deepEqual(s(50, '2026-12-25', 'rent!', 'food'), ['Rent', '2027-01-05']); // the full name always counts
  assert.deepEqual(s(20, '2026-12-25', 'Mobile Recharge for Dad', 'food'), ['Mobile recharge', '2026-12-28']);
});
test('a year of paying late, early and never: each month is counted once', () => {
  let all: { entries: Entry[]; recurring: Recurring[] } = { entries: [], recurring: [rule('2026-01-05', 'month')] };
  const payOn = new Map([['2026-02', 3], ['2026-03', 9], ['2026-05', 5], ['2026-08', 1], ['2026-09', 12], ['2026-12', 31]]);
  for (let d = '2026-01-01'; d <= '2026-12-31'; d = D.addDays(d, 1)) {
    const c = run(all.recurring, d); all = { entries: [...all.entries, ...c.entries], recurring: c.recurring };
    if (payOn.get(d.slice(0, 7)) === Number(d.slice(8))) {
      const p = Bill.planExpense(draft(8000, d, 'Rent'), null, all.recurring[0]!.id, all, { id: `p${d}`, createdAt: 1 });
      all = { entries: [...all.entries.filter((e) => !p.drop.includes(e.id)), p.entry], recurring: p.rules };
    }
  }
  assert.equal(all.entries.length, 13); // 12 months, plus January's paid early on 31 December
  assert.equal(Bill.nextOpen(all.recurring[0]!), '2027-02-05');
});
test('records from older versions get the new fields', () => {
  const { link: _l, ...e } = entry(5, '2026-12-25'); const { auto: _a, ...r } = rule('2026-12-05', 'month');
  assert.equal(upEntry(e).link, null); assert.equal(upRecurring(r).auto, true);
});

test('status: paid until the next date, overdue once it has passed', () => {
  const st = (r: Recurring, es: Entry[], today: string) => { const x = Bill.statusOf(r, es, today); return [x.state, x.due, x.paidOn]; };
  const wait = rule('2026-12-20', 'month', 1, 500, { auto: false, name: 'Test' });
  assert.deepEqual(st(wait, [], '2026-12-19'), ['due', '2026-12-20', null]);
  assert.deepEqual(st(wait, [], '2026-12-20'), ['today', '2026-12-20', null]);
  assert.deepEqual(st(wait, [], '2026-12-25'), ['overdue', '2026-12-20', null]);
  const p = Bill.planExpense(draft(450, '2026-12-25', 'Test'), null, wait.id, { entries: [], recurring: [wait] }, fresh);
  assert.deepEqual(st(p.rules[0]!, [p.entry], '2026-12-25'), ['paid', '2027-01-20', '2026-12-25']);
  assert.deepEqual(st(p.rules[0]!, [p.entry], '2027-01-20'), ['today', '2027-01-20', '2026-12-25']);
  assert.deepEqual(st(p.rules[0]!, [p.entry], '2027-01-21'), ['overdue', '2027-01-20', '2026-12-25']);
  assert.deepEqual(st(Bill.skip(p.rules[0]!), [p.entry], '2026-12-26'), ['due', '2027-02-20', null]);
  const auto = run([rule('2026-12-05', 'month')], '2026-12-25');
  assert.deepEqual(st(auto.recurring[0]!, auto.entries, '2026-12-25'), ['paid', '2027-01-05', '2026-12-05']);
  const recharge = run([rule('2026-11-27', 'days', 28, 299)], '2026-12-20');
  const q = Bill.planExpense(draft(299, '2026-12-20'), null, recharge.recurring[0]!.id, recharge, fresh);
  assert.deepEqual(st(q.rules[0]!, [...recharge.entries, q.entry], '2026-12-26'), ['paid', '2027-01-17', '2026-12-20']);
  assert.equal(st({ ...wait, paused: true }, [], '2026-12-25')[0], 'paused');
});

// ---------- friends ----------
test('splitting: equal, by hand, without me, and amounts that do not fit', () => {
  const two = (me: boolean, a: number | null = null, b: number | null = null) => ({ me, people: [{ id: 'a', fixed: a }, { id: 'b', fixed: b }] });
  const got = (amount: number, s: P.Split) => P.sharesFor(amount, s)?.map((x) => x.amount) ?? null;
  assert.deepEqual(got(60000, two(true)), [20000, 20000]);
  assert.deepEqual(got(10000, two(true)), [3333, 3333]); // the odd paisa is mine
  assert.deepEqual(got(10001, two(false)), [5001, 5000]);
  assert.deepEqual(got(60000, two(true, 10000)), [10000, 25000]);
  assert.deepEqual(got(60000, two(true, 60000, 1)), null);
  assert.deepEqual(got(60000, two(true, 60000)), null); // nothing left for b
  assert.deepEqual(got(60000, two(true, 10000, 20000)), [10000, 20000]);
  for (const s of [two(true), two(false), two(true, 10000, 20000)]) { const sh = P.sharesFor(60000, s)!; assert.deepEqual(P.sharesFor(60000, P.splitOf(60000, sh)), sh); }
  assert.deepEqual(P.splitOf(60000, P.sharesFor(60000, two(false))!), two(false));
});
test('friends: the full amount counts until they pay back, oldest expense first', () => {
  const d = emptyData(); const back = (amount: number, date: string, personId: string) => ({ id: `r${++seq}`, amount: rs(amount), from: null, to: 'a', note: '', date, time: null, createdAt: seq, personId });
  const dinner = { ...entry(600, '2026-11-28'), shares: [{ personId: 'aman', amount: rs(200) }, { personId: 'riya', amount: rs(200) }] };
  const cab = { ...entry(300, '2026-12-10', 'travel'), shares: [{ personId: 'aman', amount: rs(150) }] };
  d.entries = [cab, dinner, entry(50, '2026-12-11')];
  const owed = () => { const t = P.tabs(d); return [Math.max(0, t.get('aman')!.net), t.get('riya')?.net, Math.max(0, -t.get('aman')!.net)]; };
  const month = (m: string) => B.total(B.inMonth(P.costs(d), m));
  assert.deepEqual([owed(), month('2026-11'), month('2026-12')], [[rs(350), rs(200), 0], rs(600), rs(350)]);
  d.flows = [back(250, '2026-12-20', 'aman')];
  assert.deepEqual([owed(), month('2026-11'), month('2026-12')], [[rs(100), rs(200), 0], rs(400), rs(300)]);
  d.flows = [...d.flows, back(100, '2026-12-21', 'aman'), back(200, '2026-12-21', 'riya')];
  assert.deepEqual([owed(), month('2026-11'), month('2026-12')], [[0, 0, 0], rs(200), rs(200)]);
  assert.equal(d.entries[1]!.amount, rs(600)); // the expense itself is untouched
  d.accounts = [{ id: 'a', name: 'A', order: 0, archived: false, kind: 'savings', opening: held(1000), card: null }];
  assert.equal(Bal.balanceOf('a', d), rs(1550)); // money back goes into the account it was paid to
  d.entries = d.entries.filter((e) => e !== cab); // deleting a settled expense leaves the friend ahead
  assert.deepEqual(owed(), [0, 0, rs(150)]);
  assert.equal(B.byCategory(P.costs({ entries: [{ ...entry(100, '2026-12-01'), shares: [{ personId: 'x', amount: rs(100) }] }], flows: [back(100, '2026-12-02', 'x')] })).length, 0);
});

// ---------- accounts ----------
test('a credit card counts what is owed, and paying its bill is not spending', () => {
  const d = emptyData();
  d.accounts = [{ id: 'bank', name: 'B', order: 0, archived: false, kind: 'savings', opening: held(10000), card: null }, { id: 'cc', name: 'C', order: 1, archived: false, kind: 'credit', opening: held(-2000), card: null }];
  d.entries = [{ ...entry(500, '2026-12-10'), mode: 'credit', accountId: 'cc' }];
  assert.equal(Bal.balanceOf('cc', d), rs(-2500));
  d.flows = [{ id: 'f', amount: rs(2000), from: 'bank', to: 'cc', note: '', date: '2026-12-12', time: null, createdAt: 9, personId: null }];
  assert.deepEqual([Bal.balanceOf('cc', d), Bal.balanceOf('bank', d), B.total(P.costs(d))], [rs(-500), rs(8000), rs(500)]);
  const can = (m: T.Mode) => d.accounts.filter((a) => T.canPay(m, a)).map((a) => a.id);
  assert.deepEqual([can('upi'), can('card'), can('net'), can('credit'), can('cash')], [['bank', 'cc'], ['bank'], ['bank'], ['cc'], []]);
});

// ---------- insights ----------
test('insights: days, months, a fair comparison, pie parts', () => {
  const es = [entry(100, '2026-12-01'), entry(50, '2026-12-01', 'travel'), entry(200, '2026-12-25'), entry(70, '2026-11-20'), entry(500, '2026-11-28'), entry(10, '2026-02-28')];
  const days = I.daily(es, '2026-12'); assert.deepEqual([days.length, days[0], days[24], B.total(days.map((amount) => ({ amount })))], [31, rs(150), rs(200), rs(350)]);
  assert.deepEqual(I.monthly(es, '2027-01', 3), [{ month: '2026-11', amount: rs(570) }, { month: '2026-12', amount: rs(350) }, { month: '2027-01', amount: 0 }]);
  assert.deepEqual(I.compare(es, '2026-12', '2026-12-25'), { now: rs(350), before: rs(70), until: '2026-11-25' });
  assert.deepEqual(I.compare(es, '2026-12', '2026-12-31'), { now: rs(350), before: rs(570), until: null });
  assert.deepEqual(I.compare(es, '2026-11', '2026-12-25'), null);
  assert.deepEqual(I.compare(es, '2026-03', '2026-03-30')?.until, '2026-02-28');
  const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((c, i) => entry(10 * (7 - i), '2026-12-01', c)); const parts = I.slices(many);
  assert.deepEqual(parts.map((x) => [x.categoryId, x.amount]), [['a', rs(70)], ['b', rs(60)], ['c', rs(50)], ['d', rs(40)], ['e', rs(30)], [null, rs(30)]]);
  assert.ok(Math.abs(parts.reduce((n, x) => n + x.share, 0) - 1) < 1e-9); assert.equal(I.slices(many.slice(0, 6)).length, 6);
  assert.deepEqual([1, 95000, 100000, 1388750, 12000000].map(I.niceTop), [100, 100000, 100000, 2000000, 20000000]);
  assert.deepEqual([0, 95000, 99999, 1388750, 9994900, 12345600, 1500000000].map(I.shortINR), ['₹0', '₹950', '₹1K', '₹13.9K', '₹99.9K', '₹1.2L', '₹1.5Cr']);
});

// ---------- backup ----------
test('the app lock never goes into a backup', () => {
  const d = emptyData(); d.settings.lock = { pin: { salt: 'SALT', hash: 'HASH', rounds: 1 }, passkey: 'KEY', after: 60 };
  const text = makeBackup(d); assert.ok(!/SALT|HASH|KEY/.test(text)); const back = parseBackup(text); assert.ok(back.ok && back.data.settings.lock === null);
});
test('a backup from version 1.3.0 and earlier still imports', () => {
  const file = JSON.parse(makeBackup({ ...emptyData(), accounts: [{ id: 'a', name: 'A', order: 0, archived: false, kind: null, opening: null, card: null }], entries: [entry(5, '2026-12-25')], recurring: [rule('2026-12-05', 'month')] }));
  file.version = 1; delete file.data.flows; delete file.data.settings.cashOpening; for (const c of file.data.categories) delete c.limits; delete file.data.accounts[0].opening; delete file.data.entries[0].link; delete file.data.recurring[0].auto; delete file.data.people; delete file.data.accounts[0].kind; delete file.data.entries[0].shares; delete file.data.settings.theme; delete file.data.settings.lock;
  const back = parseBackup(JSON.stringify(file)); assert.ok(back.ok);
  assert.deepEqual([back.data.flows, back.data.settings.cashOpening, back.data.categories[0]!.limits, back.data.accounts[0]!.opening, back.data.entries[0]!.link, back.data.recurring[0]!.auto], [[], null, [], null, null, true]);
  assert.deepEqual([back.data.people, back.data.accounts[0]!.kind, back.data.entries[0]!.shares, back.data.settings.theme, back.data.settings.lock], [[], null, [], 'system', null]);
});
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
  data.accounts = [{ id: 'a1', name: 'Savings "main" 🏦', order: 0, archived: false, kind: null, opening: { amount: rs(1500), date: '2026-12-20', time: '18:30', setAt: 7 }, card: null }];
  data.settings.cashOpening = { amount: 0, date: '2026-12-21', time: '08:05', setAt: 8 };
  data.categories[0]!.limits = [{ from: '2026-12', amount: rs(4000) }];
  data.flows = [{ id: 'f', amount: rs(2000), from: 'a1', to: 'cash', note: 'ATM', date: '2026-12-24', time: '10:15', createdAt: 3, personId: 'p1' }];
  data.people = [{ id: 'p1', name: 'Aman', createdAt: 4, archived: false }];
  data.accounts[0]!.kind = 'salary'; data.settings.theme = 'dark'; data.settings.lastMode = 'net';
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
