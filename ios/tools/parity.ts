// Writes the web app's own answers, for the iPhone app's tests to match. Run from the repository's root:
//   npx tsx ios/tools/parity.ts
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { makeBackup, parseBackup } from '../../src/lib/backup.ts';
import { activityOf, balanceOf } from '../../src/lib/balance.ts';
import { billsDue, billsIn, nextOpen, planExpense, settleOld, skip, statusOf, suggest, unpay, words } from '../../src/lib/bills.ts';
import { budgetFor, byCategory, inMonth, limitsIn, safeToSpend } from '../../src/lib/budget.ts';
import { cardBillsIn, cardStatus } from '../../src/lib/cards.ts';
import { isDue, isLate, isOld, keysOf, newCode, readCode, seal, showCode } from '../../src/lib/cloud.ts';
import { addDays, addMonths, dayLabel, diffDays, nearDate, shiftMonth, shortDate } from '../../src/lib/dates.ts';
import { newestFirst } from '../../src/lib/entries.ts';
import { workbook } from '../../src/lib/excel.ts';
import { byMode, changes, compare, daily, monthly, running, shortINR, slices } from '../../src/lib/insights.ts';
import { makePin, waitAfter } from '../../src/lib/lock.ts';
import { cleanTyped, formatINR, formatTyped, paiseToTyped, pressKey, typedToPaise, type PadKey } from '../../src/lib/money.ts';
import { costs, paidBack, sharesFor, splitOf, tabs, type Debt, type Split } from '../../src/lib/people.ts';
import { catchUp, repeatLabel, resume } from '../../src/lib/recurring.ts';
import { recall } from '../../src/lib/remember.ts';
import type { Data, Entry, Mode, Recurring } from '../../src/lib/types.ts';

let seed = 20261225;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const pick = <T>(list: readonly T[]): T => list[int(0, list.length - 1)]!;
const MODES: Mode[] = ['upi', 'cash', 'card', 'credit', 'net'];
const NOTES = ['Chai', 'chai ', 'Chai latte', 'Metro', 'Metro card', 'Lunch', 'दूध', 'Café', 'Auto-rickshaw', 'Phone recharge', '', 'Rent', '7Up', 'Dinner!'];

/** Made-up months of spending, with friends, bills and odd cases. */
function invent(): Data {
  const base = parseBackup(readFileSync(new URL('./demo.json', import.meta.url), 'utf8'));
  if (!base.ok) throw new Error(base.error);
  const d = structuredClone(base.data);
  const cats = d.categories.map((c) => c.id), people = d.people.map((p) => p.id);
  const day = () => addDays('2026-12-31', -int(0, 100)), time = () => (rnd() < 0.1 ? null : `${String(int(0, 23)).padStart(2, '0')}:${String(int(0, 59)).padStart(2, '0')}`);
  // Openings and card details of every kind, so balances and statements meet each other in odd ways.
  const opening = (sign: number) => (rnd() < 0.3 ? null : { amount: sign * int(0, 900000), date: day(), time: time() ?? '09:30', setAt: 1_760_000_000_000 + int(0, 9) * 1000 });
  d.accounts = d.accounts.map((a) => (a.kind !== 'credit' ? { ...a, opening: opening(1) } : { ...a, archived: rnd() < 0.1, opening: opening(-1), card: rnd() < 0.15 ? null : { limit: rnd() < 0.2 ? null : int(100000, 5000000), statementDay: rnd() < 0.25 ? null : int(1, 31), dueDay: rnd() < 0.15 ? null : int(1, 31) } }));
  const place = (mode: Mode) => { const can = d.accounts.filter((a) => (mode === 'credit' ? a.kind === 'credit' : mode === 'upi' ? true : mode !== 'cash' && a.kind !== 'credit')); return !can.length || rnd() < 0.2 ? null : pick(can).id; };
  const entry = (i: number): Entry => {
    const amount = int(1, 90000), split = rnd() < 0.15, by = !split && rnd() < 0.08;
    return { id: `r${i}`, amount, categoryId: pick(cats), note: pick(NOTES), ...(() => { const mode = pick(MODES); return { mode, accountId: place(mode) }; })(), date: day(), time: time(), createdAt: 1_760_000_000_000 + int(0, 9) * 1000 + i, recurringId: null, link: null,
      shares: split ? people.slice(0, int(1, 2)).map((personId) => ({ personId, amount: Math.max(1, Math.floor(amount / 3)) })) : [], paidBy: by ? pick(people) : null };
  };
  d.entries = Array.from({ length: int(0, 120) }, (_, i) => entry(i));
  d.flows = Array.from({ length: int(0, 8) }, (_, i) => { const out = rnd() < 0.3; return { id: `f${i}`, amount: int(100, 60000), from: out ? 'cash' : null, to: out ? null : 'cash', note: '', date: day(), time: time(), createdAt: i, personId: out || rnd() < 0.6 ? pick(people) : null }; });
  const spots = [...d.accounts.map((a) => a.id), 'cash'];
  d.flows.push(...Array.from({ length: int(0, 12) }, (_, i) => { const from = rnd() < 0.4 ? null : pick(spots), to = pick(spots); return { id: `m${i}`, amount: int(100, 400000), from: from === to ? null : from, to, note: '', date: day(), time: time(), createdAt: 1_760_000_000_000 + i, personId: null }; }));
  d.recurring = Array.from({ length: int(0, 6) }, (_, i): Recurring => {
    const start = addDays('2026-12-25', -int(-20, 300)), unit = pick(['week', 'month', 'year', 'days'] as const);
    return { id: `b${i}`, name: pick(NOTES) || 'Bill', amount: int(100, 500000), categoryId: pick(cats), mode: pick(MODES), accountId: null, start, repeat: { unit, every: unit === 'days' ? pick([28, 84, 30, 1]) : int(1, 3) }, paused: rnd() < 0.15, createdAt: i % 3, auto: rnd() < 0.6, processedThrough: rnd() < 0.4 ? null : addDays('2026-12-20', -int(0, 60)) };
  });
  // Some bills have been paid by hand already.
  for (const rule of [...d.recurring]) {
    if (rule.paused || rnd() < 0.5) continue;
    const plan = planExpense({ amount: rule.amount, categoryId: rule.categoryId, note: rule.name, mode: rule.mode, accountId: null, date: addDays('2026-12-24', -int(0, 40)), time: '08:15', shares: [], paidBy: null }, null, rule.id, { entries: d.entries, recurring: d.recurring }, { id: `p${rule.id}`, createdAt: 1_770_000_000_000 });
    d.entries = [...d.entries.filter((e) => !plan.drop.includes(e.id)), plan.entry];
    d.recurring = d.recurring.map((r) => plan.rules.find((x) => x.id === r.id) ?? r);
  }
  d.categories = d.categories.map((c) => ({ ...c, limits: rnd() < 0.5 ? [] : [{ from: pick(['2026-08', '2026-11', '2026-12']), amount: pick([0, 50000, 300000, 900000]) }] }));
  d.settings = { ...d.settings, holdBills: rnd() < 0.7, budgets: [{ from: '2026-10', amount: 1500000 }, { from: '2026-12', amount: pick([0, 1200000, 3000000]) }] };
  return d;
}

function answers(d: Data, today: string) {
  const caught = catchUp(d.recurring, today, 5000);
  const changed = new Map(caught.rules.map((r) => [r.id, r]));
  const recurring = d.recurring.map((r) => changed.get(r.id) ?? r), entries = [...d.entries, ...caught.entries];
  const all = costs({ entries, flows: d.flows }), month = today.slice(0, 7), budget = budgetFor(d.settings.budgets, month);
  const safe = budget === null ? null : safeToSpend(budget, all, recurring, today, d.settings.holdBills);
  const open = recurring.filter((r) => !r.paused).map((rule) => {
    const plan = planExpense({ amount: rule.amount, categoryId: rule.categoryId, note: rule.name, mode: rule.mode, accountId: null, date: today, time: '10:00', shares: [], paidBy: null }, null, rule.id, { entries, recurring }, { id: 'new', createdAt: 1 });
    const paid = plan.rules[0]!, moved = planExpense({ ...plan.entry, date: addDays(today, -2) }, plan.entry, rule.id, { entries: [...entries, plan.entry], recurring: [paid] }, { id: 'x', createdAt: 1 });
    const back = unpay(paid, plan.entry.link!);
    return { entry: plan.entry, paid, movedEntry: moved.entry, movedRule: moved.rules[0]!, start: back.start, processedThrough: back.processedThrough };
  });
  return {
    today, added: caught.entries.map((e) => [e.id, e.date, String(e.createdAt)]), through: recurring.map((r) => r.processedThrough),
    back: Object.fromEntries(paidBack({ entries, flows: d.flows })), costs: all.map((e) => e.amount), order: newestFirst(entries).map((e) => e.id),
    budget, safe: safe && { spent: safe.spent, held: safe.held, available: safe.available, daysLeft: safe.daysLeft, perDay: safe.perDay, bills: safe.bills.map((b) => `${b.rule.id} ${b.date}`) },
    due: billsDue(recurring, today, addDays(today, 40)).map((b) => `${b.rule.id} ${b.date}`),
    limits: limitsIn(d.categories, all, month).map((l) => [l.category.id, String(l.spent), String(l.percent), l.state]),
    running: running(all, month), compare: compare(all, month, today), old: compare(all, shiftMonth(month, -1), today),
    recall: ['', 'c', 'ch', 'metro', 'CHAI', 'दू', 'r', '7'].map((typed) => ({ typed, found: recall(d.entries, typed, { date: today, time: '17:05' }).map((m) => [m.key, m.note, String(m.amount), m.categoryId, m.mode]) })),
    payments: open,
    friends: [...tabs({ entries, flows: d.flows })].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, t]) => { const debts = (l: Debt[]) => l.map((x) => `${x.entry.id} ${x.amount} ${x.left}`); return { id, net: t.net, theirs: debts(t.theirs), yours: debts(t.yours), paid: t.paid.map((f) => f.id) }; }),
    graphs: {
      categories: byCategory(inMonth(all, month)).map((c) => `${c.categoryId} ${c.amount}`), slices: slices(inMonth(all, month), 4).map((s) => `${s.categoryId} ${s.amount}`), months: monthly(all, month).map((m) => `${m.month} ${m.amount}`),
      ways: byMode(inMonth(all, month)).map((w) => `${w.mode} ${w.amount}`), days: daily(all, month), changes: changes(all, month, today).map((c) => `${c.categoryId} ${c.now} ${c.before}`), old: changes(all, shiftMonth(month, -1), today).map((c) => `${c.categoryId} ${c.now} ${c.before}`),
    },
    places: [...d.accounts.map((a) => a.id), 'cash'].map((id) => { const at = { ...d, entries, recurring }; return { id, now: balanceOf(id, at), then: balanceOf(id, at, addDays(today, -12)), activity: activityOf(id, at).map((a) => (a.kind === 'expense' ? a.entry.id : a.kind === 'flow' ? `flow:${a.flow.id} ${a.change}` : 'set')) }; }),
    cards: d.accounts.filter((a) => a.kind === 'credit').map((a) => { const s = cardStatus(a, { ...d, entries, recurring }, today); return { id: a.id, owed: s.owed, limit: s.limit, free: s.free, used: s.used === null ? null : String(Math.round(s.used * 1e6)), statement: s.statement, bill: s.bill }; }),
    cardBills: [-1, 0, 1, 2].map((n) => cardBillsIn(shiftMonth(month, n), { ...d, entries, recurring }, today).map((c) => `${c.account.id} ${c.date} ${c.state} ${c.billed} ${c.left}`)),
    bills: [-1, 0, 1].map((n) => billsIn(shiftMonth(month, n), { entries, recurring }, today).map((b) => `${b.key} ${b.rule?.id ?? '-'} ${b.date} ${b.amount} ${b.state === 'upcoming' ? 'due' : b.state}`)),
    status: recurring.map((r) => { const s = statusOf(r, entries, today); return [r.id, s.state, s.due, s.paidOn ?? '-', repeatLabel(r.repeat), nearDate(s.due, today)]; }),
    moved: recurring.map((r) => [settleOld(r, today).processedThrough, skip(r).processedThrough, nextOpen(skip(r)), resume(r, today).processedThrough]),
    guesses: recurring.flatMap((r) => [[r.name, r.amount, 0], [`${r.name} bill`, Math.round(r.amount * 1.4), -6], ['', r.amount, 3], [r.name.slice(0, 4), r.amount * 3, 0]] as [string, number, number][]).map(([note, amount, off], i) => { const draft = { amount, categoryId: d.categories[i % d.categories.length]!.id, note, date: addDays(today, off) }, m = suggest(draft, { entries, recurring }); return { ...draft, rule: m?.rule.id ?? null, due: m?.target.due ?? null, replaces: m?.target.replaces?.id ?? null }; }),
    plans: recurring.filter((r) => !r.paused).map((rule) => { const p = planExpense({ amount: 5000, categoryId: rule.categoryId, note: 'x', mode: 'cash', accountId: null, date: addDays(today, -3), time: '10:00', shares: [], paidBy: null }, null, rule.id, { entries, recurring }, { id: 'n', createdAt: 1 }); return { rule: rule.id, entry: p.entry, after: p.rules[0]!, drop: p.drop }; }),
  };
}
const real = parseBackup(readFileSync(new URL('./demo.json', import.meta.url), 'utf8'));
if (!real.ok) throw new Error(real.error);
const sets = [real.data, ...Array.from({ length: 24 }, invent)];
const keys = Array.from({ length: 60 }, () => { let raw = ''; const typed = Array.from({ length: int(1, 14) }, () => pick(['0', '1', '5', '9', '.', 'back'] as PadKey[])); for (const k of typed) raw = pressKey(raw, k); return { typed, raw, shown: formatTyped(raw), paise: typedToPaise(raw) }; });
const days = Array.from({ length: 80 }, () => { const a = addDays('1999-01-01', int(0, 60000)), n = int(-900, 900), m = int(-40, 40), today = pick([a, addDays(a, 1), addDays(a, int(-400, 400))]); return { a, n, m, plusDays: addDays(a, n), plusMonths: addMonths(a, m), today, gap: diffDays(a, today), label: dayLabel(a, today), short: shortDate(a, today) }; });
const amounts = [0, 1, 99, 100, 101, 1050, 99999, 100000, 12345678, 100000000, 999999999, -5, -100, -12345678].map((p) => ({ paise: p, text: formatINR(p), raw: p < 0 ? '' : paiseToTyped(p) }));
const clean = ['', '0', '007', '12,345.678', '₹1,200', '.5', '1.2.3', 'abc', '123456789012', '0.', '10.'].map((t) => ({ text: t, clean: cleanTyped(t) }));
const names = [...NOTES, '  A--b  C ', 'Ünïcode 99', '₹₹'].map((t) => ({ text: t, words: words(t) }));
const splits = Array.from({ length: 120 }, () => { const amount = int(1, 60000), split: Split = { me: rnd() < 0.7, people: Array.from({ length: int(1, 4) }, (_, i) => ({ id: `p${i}`, fixed: rnd() < 0.3 ? int(1, 20000) : null })) }, shares = sharesFor(amount, split); return { amount, split, shares, back: shares && splitOf(amount, shares) }; });
const shorts = [0, 4900, 95049, 99949, 99950, 100000, 1389900, 9994900, 9995000, 12000000, 999499900, 999500000, 3e9].map((p) => ({ paise: p, text: shortINR(p) }));

// Encryption: what the web app makes, the iPhone app has to open, and the other way round.
const code = await newCode(), cloudKeys = await keysOf(code), sealedText = makeBackup(sets[0]!, new Date(0));
const typed = await Promise.all([code, showCode(code), ` ${showCode(code).toLowerCase()}\n`, code.replace(/0/g, 'o').replace(/1/g, 'l'), code.slice(1), `${code}A`, (code[0] === 'A' ? 'B' : 'A') + code.slice(1), code.replace(/.$/, 'U'), ''].map(async (text) => ({ text, code: await readCode(text) })));
const at = (day: string) => Date.parse(`${day}T06:00:00Z`), plans = [null, '2026-12-25', '2026-12-24', '2026-12-18', '2026-12-15', '2026-12-11', '2026-12-08', '2026-06-20', '2026-12-27'].flatMap((last) => ([1, 7, 14] as const).flatMap((every) => ['2026-12-23', '2026-12-22'].map((since) => { const c = { code, every, since: at(since), last: last && at(last), print: null }; return { every, since: c.since, last: c.last || null, due: isDue(c as never, '2026-12-25'), late: isLate(c as never, '2026-12-25'), old: isOld(c as never, '2026-12-25') }; })));
const cloud = { code, shown: showCode(code), typed, vault: cloudKeys.vault, token: cloudKeys.token, sealed: await seal(sealedText, cloudKeys), length: sealedText.length, plans };
const pin = { pin: '4821', ...(await makePin('4821')), waits: Array.from({ length: 9 }, (_, i) => waitAfter(i)) };
// The spreadsheets have to come out the same to the last byte. The first is here in full, to see what differs if one doesn't.
const made = new Date(2026, 11, 25, 10, 20, 30), odd = structuredClone(sets[3]!);
odd.entries.slice(0, 6).forEach((e, i) => { e.note = ['<b>&"\'', '=1+1', 'a\u0001b\nc', '👩‍👩‍👧 family', 'é e\u0301', ' x '][i]!; });
const books = [...sets.slice(0, 8), odd].flatMap((d, i) => ['2026-12', '2026', '2025'].map((span) => { const file = Buffer.from(workbook(d, span, made)); return { set: i, span, size: file.length, sha: createHash('sha256').update(file).digest('hex'), ...(i === 0 && span === '2026-12' ? { file: file.toString('base64') } : {}) }; }));
const out = { books, oddNotes: odd.entries.slice(0, 6).map((e) => e.note), amounts, clean, keys, days, names, splits, shorts, cloud, pin, sets: sets.map((d, i) => ({ backup: JSON.parse(makeBackup(d, new Date(0))), answers: [i % 3 === 0 ? '2026-12-31' : '2026-12-25', '2026-12-01'].map((t) => answers(d, t)) })) };
writeFileSync(new URL('../KharchlyTests/parity.json', import.meta.url), JSON.stringify(out));
console.log(`${sets.length} sets, ${JSON.stringify(out).length} characters`);
