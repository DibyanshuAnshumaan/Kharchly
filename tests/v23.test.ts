// 2.3.0: trips, leftover budget, the forecast, filters, reminders and shared screenshots
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeBackup, parseBackup } from '../src/lib/backup.ts';
import { limitsIn, total } from '../src/lib/budget.ts';
import { emptyData } from '../src/lib/defaults.ts';
import { workbook } from '../src/lib/excel.ts';
import { forecast } from '../src/lib/forecast.ts';
import { cleanHome, defaultHome } from '../src/lib/home.ts';
import { budgetIn, fundTarget, toDecide, unspentIn } from '../src/lib/leftover.ts';
import { formatINR } from '../src/lib/money.ts';
import { pack, unpack } from '../src/lib/pack.ts';
import { tabs } from '../src/lib/people.ts';
import { recall } from '../src/lib/remember.ts';
import { reminder } from '../src/lib/remind.ts';
import { choices, narrow, search, WIDE } from '../src/lib/search.ts';
import { amountIn } from '../src/lib/shared.ts';
import { cleanRate, CURRENCIES, everyday, formatForeign, isRate, missedBy, toRupees, tripNow, tripOn, tripsNear } from '../src/lib/trips.ts';
import type { Data, Entry, Recurring, Trip } from '../src/lib/types.ts';

let n = 0;
const e = (amount: number, date: string, more: Partial<Entry> = {}): Entry => ({ id: `e${++n}`, amount, categoryId: 'food', note: '', mode: 'upi', accountId: null, date, createdAt: n, time: '12:00', recurringId: null, link: null, shares: [], paidBy: null, ...more });
const trip = (more: Partial<Trip> = {}): Trip => ({ id: 't1', name: 'Kyoto', start: '2026-12-10', end: '2026-12-17', budget: 60_000_00, apart: true, code: 'THB', rate: 2.45, createdAt: 1, ...more });
const data = (entries: Entry[], settings: Partial<Data['settings']> = {}): Data => { const d = emptyData(); return { ...d, entries, settings: { ...d.settings, onboarded: true, ...settings } }; };

test('another currency becomes rupees to the paisa', () => {
  assert.equal(toRupees(100_00, 2.45), 245_00); assert.equal(toRupees(150_000_00, 0.0055), 825_00); assert.equal(toRupees(12_50, 83.125), 1039_06);
  assert.equal(formatForeign({ code: 'THB', amount: 1234567_50 }), 'THB 1,234,567.50'); assert.equal(formatForeign({ code: 'IDR', amount: 150_000_00 }), 'IDR 150,000');
  for (const [typed, clean] of [['2.45', '2.45'], ['0.0055', '0.0055'], ['00.5', '0.5'], ['.5', '0.5'], ['1.2.3', '1.23'], ['abc', ''], ['1234567890', '123456'], ['0.123456789', '0.123456'], ['₹2,45', '245']] as const) assert.equal(cleanRate(typed), clean, typed);
  for (const bad of [0, -1, NaN, Infinity, 1e9, '2']) assert.equal(isRate(bad), false);
  assert.equal(new Set(CURRENCIES.map((c) => c.code)).size, CURRENCIES.length); assert.ok(CURRENCIES.every((c) => /^[A-Z]{3}$/.test(c.code) && c.name)); assert.ok(!CURRENCIES.some((c) => c.code === 'INR'));
});

test('a day finds its trip', () => {
  const a = trip(), b = trip({ id: 't2', name: 'Krabi', start: '2026-12-14', end: null });
  assert.equal(tripOn([a, b], '2026-12-09'), undefined); assert.equal(tripOn([a, b], '2026-12-10')?.id, 't1'); assert.equal(tripOn([a, b], '2026-12-15')?.id, 't2'); assert.equal(tripOn([a], '2026-12-17')?.id, 't1'); assert.equal(tripOn([a], '2026-12-18'), undefined);
  assert.deepEqual(tripsNear([a, trip({ id: 'old', end: '2026-09-01', start: '2026-08-01' }), trip({ id: 'next', start: '2027-04-01', end: '2027-04-08' })], '2026-12-28').map((t) => t.id), ['next', 't1']);
});

test('a trip with its own budget leaves the monthly budget and the limits alone', () => {
  const list = [e(500_00, '2026-12-05'), e(2450_00, '2026-12-11', { tripId: 't1', foreign: { code: 'THB', amount: 1000_00, rate: 2.45 } }), e(900_00, '2026-12-12', { tripId: 't1' }), e(100_00, '2026-12-12')];
  const own = data(list, { trips: [trip()], budgets: [{ from: '2026-12', amount: 10_000_00 }] }), counted = data(list, { ...own.settings, trips: [trip({ apart: false })] });
  assert.equal(total(everyday(own)), 600_00); assert.equal(total(everyday(counted)), 3950_00);
  assert.equal(everyday(own), everyday(own), 'worked out once'); assert.equal(everyday(data(list)), everyday(data(list)), 'the very same list without trips');
  own.categories[0]!.limits = [{ from: '2026-12', amount: 1000_00 }]; assert.equal(limitsIn(own.categories, everyday(own), '2026-12')[0]!.spent, 600_00);
  assert.equal(unspentIn(own, '2026-12'), 9400_00);
  const now = tripNow(trip(), own, '2026-12-12'); assert.equal(now.spent, 3350_00); assert.equal(now.left, 56_650_00); assert.equal(now.day, 3); assert.equal(now.days, 8); assert.equal(now.perDay, 9441_00); assert.deepEqual(now.foreign, [{ code: 'THB', amount: 1000_00 }]);
  assert.equal(tripNow(trip(), own, '2026-12-01').state, 'ahead'); assert.equal(tripNow(trip(), own, '2026-12-18').perDay, null); assert.equal(tripNow(trip({ end: null }), own, '2027-02-01').days, null);
  assert.deepEqual(missedBy(trip(), own.entries, '2026-12-28').map((x) => x.amount), [100_00]);
});

test('a friend who pays back lowers what a trip cost', () => {
  const list = [e(1000_00, '2026-12-11', { tripId: 't1', shares: [{ personId: 'p', amount: 400_00 }] })];
  const d = { ...data(list, { trips: [trip()] }), people: [{ id: 'p', name: 'Aman', createdAt: 1, archived: false }], flows: [{ id: 'f', amount: 400_00, from: null, to: 'cash', note: '', date: '2026-12-12', time: null, createdAt: 2, personId: 'p' }] };
  assert.equal(tripNow(trip(), d, '2026-12-13').spent, 600_00);
});

test('leftover budget goes on only when asked to, and follows late changes', () => {
  const list = [e(7000_00, '2026-11-10'), e(4000_00, '2026-12-03')], budgets = [{ from: '2026-10', amount: 10_000_00 }];
  const ask = data(list, { budgets });
  assert.deepEqual(budgetIn(ask, '2026-12'), { set: 10_000_00, carried: 0, amount: 10_000_00 });
  assert.deepEqual(toDecide(ask, '2026-12-02'), { month: '2026-11', amount: 3000_00 }); assert.equal(toDecide(ask, '2026-12-11'), null, 'only in the first days');
  const next = data(list, { budgets, leftovers: [{ month: '2026-11', to: 'next' }] });
  assert.equal(budgetIn(next, '2026-12')!.amount, 13_000_00); assert.equal(toDecide(next, '2026-12-02'), null); assert.equal(budgetIn(next, '2027-01')!.amount, 10_000_00, 'only the month that was asked about');
  assert.equal(budgetIn({ ...next, entries: [...list, e(1000_00, '2026-11-20')] }, '2026-12')!.amount, 12_000_00);
  for (const to of ['fund', 'none'] as const) assert.equal(budgetIn(data(list, { budgets, leftovers: [{ month: '2026-11', to }] }), '2026-12')!.amount, 10_000_00);
  const over = data([e(12_000_00, '2026-11-10')], { budgets, leftovers: [{ month: '2026-11', to: 'next' }] }); assert.equal(budgetIn(over, '2026-12')!.amount, 10_000_00, 'overspending is not held against the next month');
  assert.equal(toDecide(data([], { budgets }), '2026-12-02'), null, 'a month without expenses has nothing to say'); assert.equal(toDecide(data(list), '2026-12-02'), null, 'nor one without a budget');
  assert.equal(toDecide(data(list, { budgets, unspent: 'off' }), '2026-12-02'), null);
});

test('always carrying over adds up from month to month, starting where it was switched on', () => {
  const list = [e(7000_00, '2026-10-10'), e(7000_00, '2026-11-10'), e(4000_00, '2026-12-03'), e(1, '2027-01-02')];
  const d = data(list, { budgets: [{ from: '2026-10', amount: 10_000_00 }], unspent: 'next', unspentFrom: '2026-11' });
  assert.equal(budgetIn(d, '2026-11')!.carried, 0); assert.equal(budgetIn(d, '2026-12')!.carried, 3000_00); assert.equal(budgetIn(d, '2027-01')!.carried, 9000_00);
  assert.equal(budgetIn({ ...d, settings: { ...d.settings, leftovers: [{ month: '2026-12', to: 'none' }] } }, '2027-01')!.carried, 0, 'one month can be left out');
  const years = data(Array.from({ length: 200 }, (_, i) => e(100, `${2010 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-05`)), { budgets: [{ from: '2010-01', amount: 1000 }], unspent: 'next', unspentFrom: '2010-01' });
  assert.ok(budgetIn(years, '2026-08')!.amount > 1000);
  assert.equal(fundTarget(15_000_00, 2350_00), 45_000_00); assert.equal(fundTarget(null, 2350_00), 2350_00);
});

test('the forecast repeats everyday spending, not bills or one large purchase', () => {
  const days = Array.from({ length: 10 }, (_, i) => e(200_00, `2026-12-${String(i + 1).padStart(2, '0')}`)), rent: Recurring = { id: 'r', name: 'Rent', amount: 8000_00, categoryId: 'rent', mode: 'upi', accountId: null, start: '2026-12-20', repeat: { unit: 'month', every: 1 }, paused: false, createdAt: 1, auto: true, processedThrough: null };
  assert.deepEqual(forecast(days, [], '2026-12-10'), { amount: 6200_00, spent: 2000_00, perDay: 200_00, toCome: 21, bills: 0, once: 0 });
  assert.equal(forecast(days, [rent], '2026-12-10')!.amount, 14_200_00);
  assert.equal(forecast([...days, e(8000_00, '2026-12-01', { recurringId: 'r' })], [], '2026-12-10')!.amount, 14_200_00, 'a bill that is paid counts once');
  assert.equal(forecast([...days, e(50_000_00, '2026-12-05')], [], '2026-12-10')!.amount, 56_200_00, 'so does a laptop');
  for (const [day, why] of [['2026-12-04', 'too early'], ['2026-12-31', 'the last day']] as const) assert.equal(forecast(days, [], day), null, why);
  assert.equal(forecast(days.slice(0, 2), [], '2026-12-10'), null, 'two expenses say nothing'); assert.equal(forecast([], [rent], '2026-12-10'), null);
});

test('filters narrow by way of paying, account, trip and amount', () => {
  const list = [e(100_00, '2026-12-01'), e(250_00, '2026-12-02', { mode: 'cash' }), e(900_00, '2026-12-03', { mode: 'card', accountId: 'a' }), e(400_00, '2026-12-04', { accountId: 'a', tripId: 't1' }), e(300_00, '2026-12-05', { paidBy: 'p' })];
  const get = (x: Partial<typeof WIDE>) => narrow(list, { ...WIDE, ...x }).map((q) => q.amount / 100);
  assert.equal(narrow(list, WIDE), list); assert.deepEqual(get({ modes: ['upi'] }), [100, 400], 'what a friend paid was not paid by UPI'); assert.deepEqual(get({ modes: ['cash', 'card'] }), [250, 900]);
  assert.deepEqual(get({ places: ['a'] }), [900, 400]); assert.deepEqual(get({ places: ['cash'] }), [250]); assert.deepEqual(get({ places: ['a'], modes: ['upi'] }), [400]); assert.deepEqual(get({ tripId: 't1' }), [400]);
  assert.deepEqual(get({ min: 250_00 }), [250, 900, 400, 300]); assert.deepEqual(get({ min: 250_00, max: 400_00 }), [250, 400, 300]);
  const all = { modes: ['cash' as const, 'upi' as const], places: ['a'], tripId: 't1', min: 100_00, max: null }, chips = choices(all, { place: () => 'HDFC', trip: () => 'Kyoto', money: formatINR });
  assert.deepEqual(chips.map((c) => c.label), ['UPI', 'Cash', 'HDFC', 'Kyoto', '₹100 or more']); assert.deepEqual(chips.reduce((left, c) => choices(left, { place: () => '', trip: () => '', money: formatINR }).find((x) => x.key === c.key)!.without, all as typeof WIDE), WIDE);
});

test('search finds a trip and an amount in another currency', () => {
  const d = data([e(2450_00, '2026-12-11', { tripId: 't1', note: 'Boat', foreign: { code: 'THB', amount: 1000_00, rate: 2.45 } }), e(90_00, '2026-12-11')], { trips: [trip()] });
  for (const q of ['kyoto', 'thb 1000', 'thb 1,000', 'boat']) assert.equal(search(d, q).length, 1, q);
  const renamed = { ...d, settings: { ...d.settings, trips: [trip({ name: 'Krabi' })] } }; assert.equal(search(renamed, 'krabi').length, 1); assert.equal(search(renamed, 'kyoto').length, 0);
});

test('a price from abroad is not offered again at home', () => {
  const list = [1, 2, 3].map((i) => e(245_00, `2026-12-1${i}`, { note: 'Pad thai', tripId: 't1', foreign: { code: 'THB', amount: 100_00, rate: 2.45 } }));
  assert.equal(recall(list, 'pad', { date: '2026-12-20', time: '12:00' }).length, 0);
});

test('backups carry trips, and only call themselves newer when they have to', () => {
  const plain = data([e(100_00, '2026-12-01')], { trips: [trip()], leftovers: [{ month: '2026-11', to: 'next' }], unspent: 'next', unspentFrom: '2026-12' });
  assert.equal(JSON.parse(makeBackup(plain)).version, 4, 'the iPhone app can read this one without losing anything');
  const d = { ...plain, entries: [...plain.entries, e(245_00, '2026-12-11', { tripId: 't1', foreign: { code: 'THB', amount: 100_00, rate: 2.45 } })] };
  const text = makeBackup(d), got = parseBackup(text); assert.equal(JSON.parse(text).version, 5); assert.ok(got.ok); assert.deepEqual(got.data.entries, d.entries); assert.deepEqual({ ...got.data.settings, home: 0 }, { ...d.settings, home: 0 });
  assert.ok(!('tripId' in got.data.entries[0]!) && !('foreign' in got.data.entries[0]!));
  const breakIt = (f: (x: any) => void) => { const x = JSON.parse(text); f(x.data); return parseBackup(JSON.stringify(x)); };
  for (const f of [(x: any) => { x.settings.trips[0].start = 'soon'; }, (x: any) => { x.settings.trips[0].end = '2020-01-01'; }, (x: any) => { x.settings.trips[0].budget = -5; }, (x: any) => { x.settings.trips = {}; }, (x: any) => { x.settings.trips.push(x.settings.trips[0]); }, (x: any) => { x.entries[1].foreign.rate = 1e12; }, (x: any) => { x.entries[1].foreign.code = '<b>'; }, (x: any) => { x.entries[1].foreign.amount = 0; }, (x: any) => { x.settings.leftovers[0].month = '2026-99'; }, (x: any) => { x.settings.unspentFrom = '9999-01'; }]) assert.equal(breakIt(f).ok, false, f.toString());
  const lost = breakIt((x) => { x.settings.trips = []; x.settings.fundId = 'nothing'; }); assert.ok(lost.ok); assert.ok(!('tripId' in lost.data.entries[1]!), 'a trip that is gone is forgotten'); assert.equal(lost.data.settings.fundId, null);
  const half = breakIt((x) => { x.settings.trips[0].rate = 0; }); assert.ok(half.ok); assert.equal(half.data.settings.trips[0]!.code, null, 'a currency needs its rate');
});

test('the packed copy holds trips, and stays as it was without them', () => {
  const plain = [e(100, '2026-12-01'), e(200, '2026-12-02')], mixed = [...plain, e(245_00, '2026-12-11', { tripId: 't1' }), e(1, '2026-12-11', { foreign: { code: 'THB', amount: 1, rate: 2 } })];
  assert.equal(JSON.parse(pack(plain)!).length, 13, 'the same columns as in 2.2.0'); assert.deepEqual(unpack(pack(plain)), plain); assert.deepEqual(unpack(pack(mixed)), mixed);
  assert.equal(pack([{ ...plain[0]!, later: 1 } as unknown as Entry]), null, 'nothing unknown gets lost');
});

test('new Home sections come in where they belong, and choices stay', () => {
  const old = [{ id: 'due', on: false }, { id: 'graph', on: true }, { id: 'limits', on: true }, { id: 'recent', on: true }, { id: 'accounts', on: true }, { id: 'friends', on: false }, { id: 'goals', on: false }], now = cleanHome(old);
  assert.deepEqual(now.map((r) => r.id), ['due', 'graph', 'forecast', 'trip', 'limits', 'recent', 'accounts', 'friends', 'goals']); assert.equal(now[0]!.on, false); assert.deepEqual(cleanHome(now), now); assert.deepEqual(cleanHome([]), defaultHome());
});

test('a reminder says what is open, and no more', () => {
  const list = [e(1000_00, '2026-12-12', { note: 'Dinner', shares: [{ personId: 'p', amount: 400_00 }] }), e(400_00, '2026-12-14', { note: 'Cab', shares: [{ personId: 'p', amount: 200_00 }] })];
  const text = reminder('Aman', tabs({ entries: list, flows: [] }).get('p')!, '2026-12-28', (x) => x.note);
  assert.match(text, /^Hi Aman/); assert.match(text, /₹600 is still open/); assert.ok(text.indexOf('Cab, 14 Dec: ₹200') < text.indexOf('Dinner, 12 Dec: ₹400')); assert.ok(!text.includes('₹1,000'), 'not what the whole dinner cost');
  assert.ok(!reminder('Aman', tabs({ entries: list, flows: [] }).get('p')!, '2026-12-28', (x) => x.note, false).includes('Cab'));
  const many = Array.from({ length: 9 }, (_, i) => e(100_00, `2026-12-0${i + 1}`, { note: `N${i}`, shares: [{ personId: 'p', amount: 50_00 }] })); assert.match(reminder('Aman', tabs({ entries: many, flows: [] }).get('p')!, '2026-12-28', (x) => x.note), /and 3 more: ₹150/);
});

test('an amount is read from shared text only when there is no doubt', () => {
  for (const [text, want] of [['Paid ₹450 to Corner Kitchen', 450_00], ['You paid Rs. 1,234.50 on 12 Dec', 1234_50], ['INR 99', 99_00], ['Shared from a payment app', null], ['₹450 paid, balance ₹9,000', null], ['₹450 to A. Total ₹450.00', 450_00], ['Order 450', null], ['Mrs 45', null], ['', null], ['₹0', null]] as const) assert.equal(amountIn(text), want, text);
});

test('the spreadsheet adds trip columns only when there is a trip', () => {
  const read = (d: Data) => Buffer.from(workbook(d, '2026-12', new Date('2026-12-28T00:00:00Z'))).toString('latin1');
  const list = [e(500_00, '2026-12-05'), e(2450_00, '2026-12-11', { tripId: 't1', foreign: { code: 'THB', amount: 1000_00, rate: 2.45 } })], budgets = [{ from: '2026-11', amount: 10_000_00 }];
  assert.ok(!read(data([list[0]!], { budgets, trips: [trip()] })).includes('Other Currency')); const text = read(data(list, { budgets, trips: [trip()] }));
  for (const t of ['Other Currency', 'THB 1,000', 'Kyoto', 'on trips with their own budget']) assert.ok(text.includes(t), t);
  assert.ok(read(data([...list, e(100_00, '2026-11-02')], { budgets, leftovers: [{ month: '2026-11', to: 'next' }] })).includes('Left over from November 2026'));
});
