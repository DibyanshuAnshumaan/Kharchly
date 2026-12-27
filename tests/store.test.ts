import assert from 'node:assert/strict';
import { test } from 'node:test';
import { everything, has } from './browser.ts';
import type { Data, Entry, Mode } from '../src/lib/types.ts';
const S = await import('../src/lib/store.ts'); const R = await import('../src/lib/receipts.ts'); const { toastNow, toast } = await import('../src/ui/Toast.tsx');
const { addDays, todayISO } = await import('../src/lib/dates.ts'); const { nextOpen } = await import('../src/lib/bills.ts'); const { costs, paidBack } = await import('../src/lib/people.ts'); const { makeBackup, parseBackup } = await import('../src/lib/backup.ts');
const today = todayISO();
const settle = () => new Promise((ok) => setTimeout(ok, 12));
const draft = (o: Partial<Entry> = {}) => ({ amount: 1000, categoryId: 'food', note: 'Chai', mode: 'upi' as Mode, accountId: null, date: today, time: '10:00', shares: [], paidBy: null, ...o });
const rule = (o: object = {}) => ({ id: S.newId(), name: 'Music', amount: 11900, categoryId: 'food', mode: 'upi' as Mode, accountId: null, start: today, repeat: { unit: 'month' as const, every: 1 }, paused: false, createdAt: 1, auto: true, processedThrough: null, ...o });
/** What is there, whatever its order. */
const bag = (d: Data) => [d.entries, d.recurring, d.flows, d.accounts, d.people, d.goals].map((l) => l.map((x) => JSON.stringify(Object.entries(x).sort((a, b) => (a[0] < b[0] ? -1 : 1)))).sort());
const picture = (name: string) => ({ id: S.newId(), full: new Blob([`${name} big`], { type: 'image/jpeg' }), small: new Blob([name], { type: 'image/jpeg' }) });
const read = async (r: { id: string }, small = true) => (await R.pictureOf(r as never, small))?.text();

test('Undo of a one-tap payment brings back the expense it replaced, and its receipt', async () => {
  await S.restore({ ...S.getState().data, settings: { ...S.getState().data.settings, onboarded: true } });
  await S.saveRecurring(rule());
  const added = S.getState().data.entries[0]!; assert.equal(added.id.slice(0, 5), 'bill:');
  await R.changeReceipts(added.id, { add: [picture('bill')], remove: [] });
  const before = bag(S.getState().data);
  await S.saveExpense(draft({ note: 'Music', amount: 11900 }), null, S.getState().data.recurring[0]!.id, [], true); await settle();
  const now = S.getState().data.entries; assert.equal(now.length, 1); assert.notEqual(now[0]!.id, added.id); assert.equal(R.receiptsOf(now[0]!.id).length, 1, 'the receipt follows');
  toastNow()!.action!.run(); await settle();
  assert.deepEqual(bag(S.getState().data), before); assert.equal(await read(R.receiptsOf(added.id)[0]!), 'bill');
});
test('receipts follow their expense, and never leave the phone', async () => {
  await S.saveExpense(draft({ note: 'Shoes' }), null, null, [], false, { add: [picture('front'), picture('back')], remove: [] }); await settle();
  const e = S.getState().data.entries.find((x) => x.note === 'Shoes')!; assert.deepEqual(await Promise.all(R.receiptsOf(e.id).map((r) => read(r, false))), ['front big', 'back big']);
  assert.ok(!makeBackup(S.getState().data).includes(R.receiptsOf(e.id)[0]!.id), 'not in a backup'); assert.ok(!JSON.stringify(S.getState().data).includes('front'));
  await S.saveExpense({ ...draft({ note: 'Shoes' }) }, e, null, [], false, { add: [], remove: [R.receiptsOf(e.id)[0]!.id] }); await settle(); assert.deepEqual(await Promise.all(R.receiptsOf(e.id).map((r) => read(r))), ['back']);
  const now = S.getState().data.entries.find((x) => x.id === e.id)!; await S.deleteEntry(now); assert.equal(R.receiptsOf(e.id).length, 0); toastNow()!.action!.run(); await settle(); assert.deepEqual(await Promise.all(R.receiptsOf(e.id).map((r) => read(r))), ['back'], 'Undo brings it back');
  await S.deleteEntry(now); await R.openReceipts(); await R.bringReceipts(e.id); assert.equal(R.receiptsOf(e.id).length, 0, 'gone for good the next time the app opens');
});
test('coming back reads nothing again unless something changed', async () => {
  const same = S.getState().data; await S.comeBack(); assert.equal(S.getState().data, same);
  localStorage.setItem('kharchly-mark', 'another window'); await S.comeBack(); assert.notEqual(S.getState().data, same); assert.deepEqual(bag(S.getState().data), bag(same));
  const again = S.getState().data; await S.comeBack(); assert.equal(S.getState().data, again);
});

/** Someone tapping about at random for a while. Undo has to give back exactly what was there, and nothing may be counted twice. */
test('tapping about at random', async () => {
  let steps = 0, undone = 0;
  for (let seed = 0; seed < 60; seed++) {
    let r = seed * 104729 + 17; const roll = (n: number) => { r = (r * 1103515245 + 12345) % 2147483648; return Math.floor((r / 2147483648) * n); };
    const one = <T>(l: T[]): T | undefined => l[roll(l.length)]; const day = () => addDays(today, -roll(45)); const time = () => `${10 + roll(14)}:${10 + roll(50)}`;
    const { emptyData } = await import('../src/lib/defaults.ts'); await S.restore(emptyData());
    const D = () => S.getState().data;
    const made = () => { const mode = (['upi', 'cash', 'card', 'credit', 'net'] as Mode[])[roll(5)]!, amount = 100 + roll(90000), p = one(D().people.filter((x) => !x.archived)); return draft({ amount, note: ['Chai', 'Rent', 'Wi-Fi', '', 'Metro'][roll(5)]!, mode, accountId: mode === 'cash' ? null : one(D().accounts)?.id ?? null, date: day(), time: time(), ...(p && roll(4) === 0 ? (roll(2) ? { shares: [{ personId: p.id, amount: Math.floor(amount / 2) }] } : { paidBy: p.id }) : {}) }); };
    for (let i = 0; i < 40; i++) {
      steps++; const before = D(); toast(''); let undoes = true; const live = D().recurring.filter((x) => !x.paused);
      switch (roll(14)) {
        case 0: case 1: await S.saveExpense(made(), null, null, [], true); break;
        case 2: case 3: { const b = one(live); if (b) await S.saveExpense({ ...made(), note: b.name, shares: [], paidBy: null }, null, b.id, [], true); break; }
        case 4: await S.saveExpense(made(), null, one([null, one(live)?.id ?? null])!); undoes = false; break;
        case 5: { const e = one(D().entries); if (e) await S.saveExpense(made(), e, one([null, e.link?.ruleId ?? null, one(live)?.id ?? null])!); undoes = false; break; }
        case 6: case 7: { const e = one(D().entries); if (e) await S.deleteEntry(e); break; }
        case 8: await S.saveRecurring(rule({ name: ['Rent', 'Wi-Fi', 'Music'][roll(3)], amount: 1000 + roll(90000), start: day(), repeat: { unit: (['month', 'week', 'days'] as const)[roll(3)]!, every: 1 + roll(28) }, auto: roll(2) === 0 })); undoes = false; break;
        case 9: case 10: { const b = one(live); if (b) await S.skipOnce(b); break; }
        case 11: await S.addAccount(`A${steps}`, 'savings', roll(2) ? roll(100000) : null, null); undoes = false; break;
        case 12: await S.savePerson({ id: S.newId(), name: `P${steps}`, createdAt: steps, archived: false }); undoes = false; break;
        default: { const f = one(D().flows); if (f && roll(2)) { await S.deleteFlow(f); } else { await S.saveFlow({ amount: 1 + roll(9000), from: null, to: 'cash', note: '', date: day(), time: time(), personId: one(D().people)?.id ?? null }, null); undoes = false; } }
      }
      const note = toastNow();
      if (undoes && D() !== before && note?.action?.label === 'Undo' && roll(3) > 0) {
        note.action.run(); await settle(); undone++;
        assert.deepEqual(bag(D()), bag(before), `seed ${seed}, step ${i}, after “${note.text}”`);
      }
      for (const l of [D().entries, D().recurring, D().accounts, D().flows]) assert.equal(new Set(l.map((x) => x.id)).size, l.length);
      for (const b of D().recurring) if (b.repeat.unit !== 'days') { const due = D().entries.flatMap((e) => (e.link?.ruleId === b.id ? [e.link.due] : e.id.startsWith(`bill:${b.id}:`) ? [e.id.slice(-10)] : [])); assert.equal(new Set(due).size, due.length, `seed ${seed}: ${b.name} counted twice for one date`); nextOpen(b); }
      const sum = (l: { amount: number }[]) => l.reduce((n, x) => n + x.amount, 0); assert.equal(sum(costs(D())), sum(D().entries) - [...paidBack(D()).values()].reduce((a, b) => a + b, 0));
    }
    const kept = bag(D()); await S.refresh(); assert.deepEqual(bag(D()), kept, 'the phone holds what the screen showed'); assert.ok(parseBackup(makeBackup(D())).ok);
  }
  console.log(`# at random: ${steps} steps, ${undone} undone`);
});
test('the packed copy is never out of date, not even with two windows', async () => {
  const { emptyData } = await import('../src/lib/defaults.ts'); const db = await import('../src/lib/db.ts'); const { pack, unpack } = await import('../src/lib/pack.ts');
  const many = Array.from({ length: 400 }, (_, i) => ({ ...draft({ note: `N${i} “₹” \u2028`, amount: i + 1, shares: i % 7 ? [] : [{ personId: 'p', amount: 1 }] }), id: `m${i}`, createdAt: i, recurringId: null, link: null }));
  await S.restore({ ...emptyData(), entries: many }); const has = () => everything().includes('"key":"entries"');
  assert.deepEqual(unpack(pack(many)), many); assert.equal(pack([{ ...many[0]!, later: 1 } as never]), null, 'nothing unknown gets lost'); assert.equal(unpack('[[1],[2,3]]'), null);
  assert.ok(!has()); await S.packNow(); assert.ok(has()); await S.refresh(); assert.ok(db.wasPacked); assert.deepEqual(bag(S.getState().data)[0]!.length, 400);
  const e = S.getState().data.entries[3]!; await S.saveExpense({ ...draft({ note: 'Changed' }) }, e, null); assert.ok(!has(), 'gone with the change'); await S.refresh(); assert.ok(!db.wasPacked); assert.ok(S.getState().data.entries.some((x) => x.note === 'Changed'));
  // Another window saves something this one hasn't heard of yet.
  const other = await new Promise<any>((ok) => { const r = indexedDB.open('kharchly', 4); r.onsuccess = () => ok(r.result); });
  await new Promise<void>((ok) => { const tx = other.transaction(['entries', 'pack'], 'readwrite'); tx.objectStore('entries').put({ ...many[0], id: 'other' }); tx.objectStore('pack').clear(); tx.objectStore('pack').put({ key: 'change', id: 'theirs' }); tx.oncomplete = () => ok(); });
  await S.packNow(); assert.ok(!has(), 'this window refuses to pack an incomplete list');
  await S.saveExpense(draft({ note: 'Mine' }), null, null); await S.packNow(); assert.ok(!has(), 'nor after a change of its own'); await S.refresh(); assert.equal(S.getState().data.entries.length, 402); await S.packNow(); assert.ok(has());
  await S.setBudget(500); assert.ok(has(), 'a setting leaves it alone');
});
test('Erase leaves nothing behind', async () => {
  await S.saveExpense(draft({ note: 'Secret Chai' }), null, null, [], false, { add: [picture('secret')], remove: [] }); await settle(); await S.packNow(); localStorage.setItem('kharchly-slow', 'x');
  assert.ok(everything().includes('Secret Chai')); assert.ok(has('kharchly-receipts'));
  await S.eraseAll(); assert.ok(!everything().includes('Secret Chai')); assert.ok(!has('kharchly-receipts')); assert.equal(localStorage.getItem('kharchly-slow'), null);
});
