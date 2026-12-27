import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { makeBackup, parseBackup } from '../src/lib/backup.ts';
import { activityOf, balanceOf } from '../src/lib/balance.ts';
import { total } from '../src/lib/budget.ts';
import { cardStatus, dayIn, usedText } from '../src/lib/cards.ts';
import { emptyData } from '../src/lib/defaults.ts';
import { workbook } from '../src/lib/excel.ts';
import { byMode, changes, running } from '../src/lib/insights.ts';
import { costs, tabs } from '../src/lib/people.ts';
import { recall } from '../src/lib/remember.ts';
import { CASH, type Account, type Data, type Entry, type Flow } from '../src/lib/types.ts';
import { crc32 } from '../src/lib/xlsx.ts';

const rs = (n: number) => Math.round(n * 100);
let seq = 0;
const entry = (amount: number, date: string, over: Partial<Entry> = {}): Entry =>
  ({ id: `e${++seq}`, amount: rs(amount), categoryId: 'food', note: '', mode: 'upi', accountId: null, date, createdAt: seq, recurringId: null, time: null, link: null, shares: [], paidBy: null, ...over });
const flow = (amount: number, date: string, from: string | null, to: string | null, personId: string | null = null): Flow => ({ id: `f${++seq}`, amount: rs(amount), from, to, note: '', date, time: null, createdAt: seq, personId });
const share = (amount: number, personId = 'aman') => [{ personId, amount: rs(amount) }];
const make = (over: Partial<Data>): Data => ({ ...emptyData(), ...over });

// ---------- friends, both ways ----------
test('one net amount per friend, whoever paid', () => {
  const dinner = entry(600, '2026-12-01', { shares: share(300) });
  const cab = entry(200, '2026-12-03', { paidBy: 'aman' });
  const d = { entries: [dinner], flows: [] as Flow[] };
  const net = () => tabs(d).get('aman')!.net / 100;
  const cost = () => total(costs(d)) / 100;
  assert.deepEqual([net(), cost()], [300, 600]);
  d.entries = [dinner, cab]; // his ₹200 for your cab comes off the ₹300 he owes
  assert.deepEqual([net(), cost()], [100, 600]);
  assert.deepEqual(tabs(d).get('aman')!.theirs.map((x) => x.left / 100), [100]);
  assert.deepEqual(tabs(d).get('aman')!.yours.map((x) => x.left / 100), [0]);
  d.flows = [flow(100, '2026-12-05', null, 'bank', 'aman')];
  assert.deepEqual([net(), cost()], [0, 500]); // 300 for dinner and 200 for the cab, exactly your own share
});
test('owing a friend, paying part, then all of it', () => {
  const d = { entries: [entry(450, '2026-12-01', { paidBy: 'riya' }), entry(50, '2026-12-02', { paidBy: 'riya' })], flows: [] as Flow[] };
  const t = () => tabs(d).get('riya')!;
  assert.deepEqual([t().net, total(costs(d))], [-rs(500), rs(500)]);
  d.flows = [flow(460, '2026-12-03', 'bank', null, 'riya')];
  assert.deepEqual([t().net, t().yours.map((x) => x.left)], [-rs(40), [0, rs(40)]]);
  assert.equal(total(costs(d)), rs(500)); // paying a friend back is not spending a second time
  d.flows = [...d.flows, flow(40, '2026-12-04', CASH, null, 'riya')]; // the app never changes a list, it makes a new one
  assert.equal(t().net, 0);
});
test('money that went to a friend and came back does not settle a later share', () => {
  const d = { entries: [entry(200, '2026-12-01', { paidBy: 'aman' }), entry(600, '2026-12-09', { shares: share(300) })], flows: [flow(200, '2026-12-02', 'bank', null, 'aman')] };
  assert.deepEqual([tabs(d).get('aman')!.net, tabs(d).get('aman')!.theirs[0]!.left, total(costs(d))], [rs(300), rs(300), rs(800)]);
});
test('5,000 random ledgers agree with adding everything up separately', () => {
  let r = 7; const rand = (n: number) => { r = (r * 1103515245 + 12345) % 2147483648; return Math.floor((r / 2147483648) * n); };
  for (let i = 0; i < 5000; i++) {
    const entries: Entry[] = [], flows: Flow[] = [];
    let net = 0;
    for (let k = rand(9); k >= 0; k--) {
      const amount = 1 + rand(900), date = `2026-12-${String(1 + rand(28)).padStart(2, '0')}`;
      const what = rand(4);
      if (what === 0) { entries.push(entry(amount + rand(500), date, { shares: share(amount) })); net += amount; }
      else if (what === 1) { entries.push(entry(amount, date, { paidBy: 'aman' })); net -= amount; }
      else if (what === 2) { flows.push(flow(amount, date, null, 'bank', 'aman')); net -= amount; }
      else { flows.push(flow(amount, date, 'bank', null, 'aman')); net += amount; }
    }
    const t = tabs({ entries, flows }).get('aman')!;
    assert.equal(t.net, rs(net));
    const open = (list: { left: number; amount: number }[]) => { for (const x of list) assert.ok(x.left >= 0 && x.left <= x.amount); return list.reduce((n, x) => n + x.left, 0); };
    const theirs = open(t.theirs), yours = open(t.yours);
    if (t.net >= 0) assert.ok(theirs <= t.net && yours === 0, 'nothing you owe is still open'); else assert.ok(yours <= -t.net && theirs === 0, 'nothing they owe is still open');
    for (const c of costs({ entries, flows })) assert.ok(c.amount >= 0);
  }
});
test('what a friend paid leaves every account alone, and paying them back does not', () => {
  const bank: Account = { id: 'bank', name: 'Bank', kind: 'savings', order: 0, archived: false, opening: { amount: rs(1000), date: '2026-12-01', time: '08:00', setAt: 0 }, card: null };
  const d = make({ accounts: [bank], entries: [entry(200, '2026-12-02', { paidBy: 'aman', accountId: 'bank' }), entry(70, '2026-12-02', { paidBy: 'aman', mode: 'cash' })] });
  d.settings.cashOpening = bank.opening;
  assert.deepEqual([balanceOf('bank', d), balanceOf(CASH, d)], [rs(1000), rs(1000)]);
  d.flows = [flow(200, '2026-12-03', 'bank', null, 'aman')];
  assert.equal(balanceOf('bank', d), rs(800));
  assert.deepEqual(activityOf('bank', d).map((a) => a.kind), ['flow', 'set']);
  assert.equal(balanceOf('bank', d, '2026-12-02'), rs(1000));
  assert.equal(balanceOf('bank', d, '2026-11-30'), null);
  assert.deepEqual(byMode(d.entries), [{ mode: null, amount: rs(270) }]);
});

// ---------- credit cards ----------
const card = (over: Partial<Account> = {}): Account => ({ id: 'cc', name: 'Card', kind: 'credit', order: 0, archived: false, opening: { amount: -rs(1000), date: '2026-10-01', time: '08:00', setAt: 0 }, card: { limit: rs(50000), statementDay: 5, dueDay: 25 }, ...over });
const swipe = (amount: number, date: string) => entry(amount, date, { mode: 'credit', accountId: 'cc' });
test('a card day that a month lacks becomes its last day', () => {
  assert.deepEqual([dayIn('2027-02', 31), dayIn('2028-02', 30), dayIn('2026-12', 31), dayIn('2026-11', 31)], ['2027-02-28', '2028-02-29', '2026-12-31', '2026-11-30']);
});
test('limit used, statement and due date', () => {
  const d = make({ accounts: [card()], entries: [swipe(4000, '2026-12-01'), swipe(700, '2026-12-05'), swipe(300, '2026-12-06')] });
  const at = (today: string) => cardStatus(d.accounts[0]!, d, today);
  let s = at('2026-12-10');
  assert.deepEqual([s.owed, s.free, s.used, s.statement], [rs(6000), rs(44000), 0.12, '2027-01-05']);
  assert.deepEqual(s.bill, { due: '2026-12-25', state: 'due', billed: rs(5700), left: rs(5700) }); // the 6th is on the next statement
  d.flows = [flow(5000, '2026-12-20', 'bank', 'cc')];
  assert.deepEqual([at('2026-12-25').bill!.state, at('2026-12-25').bill!.left], ['today', rs(700)]);
  assert.equal(at('2026-12-26').bill!.state, 'overdue');
  d.flows = [...d.flows, flow(700, '2026-12-26', 'bank', 'cc')];
  assert.deepEqual([at('2026-12-27').bill!.state, at('2026-12-27').bill!.left, at('2026-12-27').owed], ['paid', 0, rs(300)]);
  s = at('2027-01-05'); // a new statement closes today
  assert.deepEqual(s.bill, { due: '2027-01-25', state: 'due', billed: rs(300), left: rs(300) });
});
test('a due day before the statement day falls in the next month', () => {
  const d = make({ accounts: [card({ card: { limit: null, statementDay: 31, dueDay: 18 } })] });
  const s = (today: string) => cardStatus(d.accounts[0]!, d, today).bill!.due;
  assert.deepEqual([s('2026-12-30'), s('2026-12-31'), s('2027-02-27'), s('2027-02-28')], ['2026-12-18', '2027-01-18', '2027-02-18', '2027-03-18']);
});
test('a card set up after its last statement does not guess what was billed', () => {
  const d = make({ accounts: [card({ opening: { amount: -rs(900), date: '2026-12-20', time: '08:00', setAt: 0 } })] });
  const bill = (today: string) => cardStatus(d.accounts[0]!, d, today).bill!;
  assert.deepEqual(bill('2026-12-22'), { due: '2026-12-25', state: 'due', billed: null, left: null });
  assert.deepEqual(bill('2026-12-26'), { due: '2027-01-25', state: 'due', billed: null, left: null }); // never nags about an amount it doesn't know
  assert.equal(bill('2027-01-26').state, 'overdue');
});
test('details left empty show nothing, and an overpaid card is paid', () => {
  const none = make({ accounts: [card({ card: null })] });
  assert.deepEqual(cardStatus(none.accounts[0]!, none, '2026-12-10'), { owed: rs(1000), limit: null, free: null, used: null, statement: null, bill: null });
  const over = make({ accounts: [card()], flows: [flow(1500, '2026-12-08', 'bank', 'cc')] });
  const s = cardStatus(over.accounts[0]!, over, '2026-12-10');
  assert.deepEqual([s.owed, s.free, s.used, s.bill!.state], [-rs(500), rs(50000), 0, 'paid']);
  const dueOnly = make({ accounts: [card({ card: { limit: null, statementDay: null, dueDay: 25 } })] });
  assert.deepEqual([cardStatus(dueOnly.accounts[0]!, dueOnly, '2026-12-25').bill!.state, cardStatus(dueOnly.accounts[0]!, dueOnly, '2026-12-26').bill!.due], ['today', '2027-01-25']);
});

test('a card with no amount entered counts what is logged on it, from nothing', () => {
  const d = make({ accounts: [card({ opening: null })] });
  const at = (today = '2026-12-22') => cardStatus(d.accounts[0]!, d, today);
  assert.deepEqual([at().owed, at().free, at().used, at().bill!.billed], [0, rs(50000), 0, null]); // no bill is made up
  d.entries = [swipe(300, '2026-12-21')];
  assert.deepEqual([at().owed, at().free, at().used], [rs(300), rs(49700), 0.006]);
  assert.deepEqual([at('2027-01-06').bill!.billed, at('2027-01-06').bill!.state], [rs(300), 'due']);
  d.flows = [flow(5000, '2026-12-22', 'bank', 'cc')]; // the rest of that payment was for things never logged
  d.entries.push(swipe(120, '2026-12-23'));
  assert.equal(at('2026-12-24').owed, rs(120));
  assert.equal(balanceOf('cc', d, '2026-12-21'), -rs(300));
  assert.deepEqual(activityOf('cc', d).map((a) => a.kind), ['expense', 'flow', 'expense']);
});
test('a small purchase on a big limit still shows', () => {
  const d = make({ accounts: [card({ opening: null, card: { limit: rs(200000), statementDay: null, dueDay: null } })], entries: [swipe(300, '2026-12-21')] });
  const { used } = cardStatus(d.accounts[0]!, d, '2026-12-22');
  assert.equal(used, 0.0015);
  assert.deepEqual([usedText(used!), usedText(0), usedText(0.094), usedText(1.2), usedText(0.01)], ['Under 1%', '0%', '9%', '120%', '1%']);
});

// ---------- Quick Add that remembers ----------
const now = { date: '2026-12-25', time: '17:00' };
test('"Ch" offers chai as it is usually bought', () => {
  const list = [...[1, 5, 9, 14, 20].map((n) => entry(20, `2026-12-${String(n).padStart(2, '0')}`, { note: 'Chai', time: '17:10' })), entry(35, '2026-12-22', { note: 'chai', time: '10:00' }), entry(300, '2026-12-23', { note: 'Phone charger', categoryId: 'shopping' })];
  const [first, second] = recall(list, 'Ch', now);
  assert.deepEqual([first!.note, first!.amount, first!.categoryId, first!.mode, first!.times], ['chai', rs(20), 'food', 'upi', 6]);
  assert.equal(second!.note, 'Phone charger'); // the start of any word counts, after names that begin that way
  assert.deepEqual(recall(list, 'hai', now), []);
  assert.deepEqual(recall(list, 'phone ch', now).map((m) => m.note), ['Phone charger']);
  assert.deepEqual(recall(list, '', now).map((m) => m.key), ['chai']); // something bought once is not a habit
});
test('a price that went up is learned after it has been paid as often', () => {
  const old = [1, 2, 3].map((n) => entry(20, `2026-11-0${n}`, { note: 'Chai' }));
  const up = [1, 2, 3].map((n) => entry(25, `2026-12-0${n}`, { note: 'Chai' }));
  assert.equal(recall([...old, ...up.slice(0, 2)], 'chai', now)[0]!.amount, rs(20));
  assert.equal(recall([...old, ...up], 'chai', now)[0]!.amount, rs(25));
});
test('the time of day decides what is offered first', () => {
  const list = [2, 4, 6, 8].flatMap((n) => [entry(60, `2026-12-0${n}`, { note: 'Breakfast', time: '08:30' }), entry(20, `2026-12-0${n}`, { note: 'Chai', time: '17:15' })]);
  assert.equal(recall(list, '', { date: '2026-12-10', time: '08:00' })[0]!.note, 'Breakfast');
  assert.equal(recall(list, '', { date: '2026-12-10', time: '17:00' })[0]!.note, 'Chai');
  const night = [1, 2].map((n) => entry(10, `2026-12-0${n}`, { note: 'Late', time: '23:50' }));
  assert.equal(recall([...night, ...list], '', { date: '2026-12-03', time: '00:10' })[0]!.note, 'Late');
});
test('bills, shared expenses and removed categories are not offered', () => {
  const list = [entry(8000, '2026-12-01', { note: 'Rent', recurringId: 'r' }), entry(600, '2026-12-01', { note: 'Dinner', shares: share(300) }), entry(100, '2026-12-01', { note: 'Taxi', paidBy: 'aman' }), entry(50, '2026-12-01', { note: 'Gone', categoryId: 'old' }), entry(50, '2026-12-01')];
  for (const q of ['rent', 'dinner', 'taxi', 'gone']) assert.deepEqual(recall(list, q, now, (e) => e.categoryId !== 'old'), [], q);
});

// ---------- insights ----------
test('running total and changes against last month', () => {
  const list = [entry(100, '2026-12-01'), entry(50, '2026-12-03'), entry(30, '2026-11-02'), entry(500, '2026-11-28'), entry(80, '2026-11-10', { categoryId: 'travel' })];
  assert.deepEqual([running(list, '2026-12')[0], running(list, '2026-12')[2], running(list, '2026-12').at(-1), running(list, '2026-12').length], [rs(100), rs(150), rs(150), 31]);
  assert.deepEqual(changes(list, '2026-12', '2026-12-25'), [{ categoryId: 'food', now: rs(150), before: rs(30) }, { categoryId: 'travel', now: 0, before: rs(80) }]);
  assert.deepEqual(changes(list, '2026-10', '2026-12-25'), []);
});

// ---------- backup ----------
test('a backup keeps what friends paid and the card details', () => {
  const d = make({ accounts: [card()], people: [{ id: 'aman', name: 'Aman', createdAt: 1, archived: false }], entries: [entry(200, '2026-12-01', { paidBy: 'aman' })], flows: [flow(50, '2026-12-02', 'cc', null, 'aman')] });
  const back = parseBackup(makeBackup(d));
  assert.ok(back.ok);
  assert.deepEqual([back.data.entries, back.data.flows, back.data.accounts], [d.entries, d.flows, d.accounts]);
  const file = JSON.parse(makeBackup(d));
  const tamper = (change: (f: any) => void) => { const f = structuredClone(file); change(f); return parseBackup(JSON.stringify(f)); };
  assert.equal(tamper((f) => { f.data.flows[0].personId = null; }).ok, false, 'money can only leave for a friend');
  assert.equal(tamper((f) => { f.data.flows[0].from = null; }).ok, false);
  assert.equal(tamper((f) => { f.data.accounts[0].card.limit = -5; }).ok, false);
  const odd = tamper((f) => { f.data.accounts[0].card.dueDay = 99; f.data.entries[0].shares = share(10); });
  assert.ok(odd.ok); assert.deepEqual([odd.data.accounts[0]!.card!.dueDay, odd.data.entries[0]!.shares], [null, []]);
  const older = tamper((f) => { f.version = 3; delete f.data.accounts[0].card; delete f.data.entries[0].paidBy; f.data.flows = []; });
  assert.ok(older.ok); assert.deepEqual([older.data.accounts[0]!.card, older.data.entries[0]!.paidBy], [null, null]);
});

// ---------- Excel ----------
const book = (): Data => {
  const d = make({
    people: [{ id: 'aman', name: 'Aman', createdAt: 1, archived: false }], accounts: [{ ...card(), id: 'bank', name: 'Bank & "Co" <1>', kind: 'savings', card: null }, card()],
    entries: [entry(125000.5, '2026-12-01', { note: '=1+1', time: '09:05', accountId: 'bank' }), entry(600, '2026-12-05', { note: 'Dinner 🍕 \u0001 <b>', time: '20:30', mode: 'credit', accountId: 'cc', shares: share(200) }), entry(80, '2026-12-06', { note: 'Cab', categoryId: 'travel', paidBy: 'aman' }), entry(20, '2026-12-07', { mode: 'cash', time: '00:00' }), entry(999, '2026-11-30', { note: 'Last month' })],
    flows: [flow(50000, '2026-12-01', null, 'bank'), flow(120, '2026-12-08', null, 'bank', 'aman'), flow(500, '2026-12-09', 'bank', CASH)],
  });
  d.settings.budgets = [{ from: '2026-11', amount: rs(20000) }];
  return d;
};
test('the zip checksum matches the published one', () => { assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926); });
test('the Excel file opens in another program with the right values', (t) => {
  const python = `import sys, json, zipfile, openpyxl
z = zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None
v = openpyxl.load_workbook(sys.argv[1], data_only=True); f = openpyxl.load_workbook(sys.argv[1])
print(json.dumps({"names": v.sheetnames, "sheets": [[[None if c is None else str(c) if not isinstance(c, (int, float)) else c for c in r] for r in s.iter_rows(values_only=True)] for s in v], "types": f["Expenses"]["C2"].data_type, "filter": f["Expenses"].auto_filter.ref}))`;
  try { execFileSync('python3', ['-c', 'import openpyxl']); } catch { t.skip('needs Python with openpyxl'); return; }
  const read = (span: string) => { const file = join(mkdtempSync(join(tmpdir(), 'kh-')), 'x.xlsx'); writeFileSync(file, workbook(book(), span)); return JSON.parse(execFileSync('python3', ['-I', '-c', python, file], { encoding: 'utf8' })); };
  const month = read('2026-12');
  assert.deepEqual([month.names, month.types, month.filter], [['Summary', 'Expenses', 'Money In and Moves'], 's', 'A1:J5']);
  const rows = month.sheets[1];
  assert.deepEqual(rows[1], ['2026-12-01 00:00:00', '09:05:00', '=1+1', 'Food', 'UPI', 'Bank & "Co" <1>', 125000.5, null, 125000.5, null]);
  assert.deepEqual(rows[2], ['2026-12-05 00:00:00', '20:30:00', 'Dinner 🍕  <b>', 'Food', 'Credit Card', 'Card', 600, 200, 400, 'Aman']);
  assert.deepEqual([rows[3][4], rows[3][5], rows[4][1], rows[4][5]], ['Paid by Aman', null, '00:00:00', 'Cash']);
  const cell = (sheet: any[][], name: string) => sheet.find((r) => r[0] === name)?.[1];
  assert.deepEqual([cell(month.sheets[0], 'Food'), cell(month.sheets[0], 'Travel'), cell(month.sheets[0], 'Total'), cell(month.sheets[0], 'Over by')], [125420.5, 80, 125500.5, 105500.5]);
  assert.deepEqual(month.sheets[2].slice(1).map((r: any[]) => r.slice(2, 6)), [['Money in', null, 'Bank & "Co" <1>', 50000], ['Aman paid back', 'Aman', 'Bank & "Co" <1>', 120], ['Moved', 'Bank & "Co" <1>', 'Cash', 500]]);
  const year = read('2026');
  assert.deepEqual([cell(year.sheets[0], 'November 2026'), cell(year.sheets[0], 'December 2026'), cell(year.sheets[0], 'Total')], [999, 125500.5, 126499.5]);
  assert.deepEqual(read('2025').names, ['Summary', 'Expenses']);
});
