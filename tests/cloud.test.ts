import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as C from '../src/lib/cloud.ts';
import { localEnv } from '../server/local.ts';
import { handle, networks, tidy } from '../server/worker.ts';

const APP = 'https://dibyanshuanshumaan.github.io', DAY = 86_400_000;
/** Sends the app's own requests to the real server code, at a time the test chooses. */
function setup() {
  const env = localEnv(APP); const at = { now: Date.parse('2026-12-25T10:00:00Z'), ip: '10.0.0.1', origin: APP };
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const body = init.body as string | undefined;
    return handle(new Request(url, { method: init.method!, headers: { ...(init.headers as object), origin: at.origin, 'cf-connecting-ip': at.ip, ...(body ? { 'content-length': String(body.length) } : {}) }, ...(body ? { body } : {}) }), env, at.now);
  }) as typeof fetch;
  return { env, at };
}
const why = (w: C.Trouble) => (e: unknown) => e instanceof C.CloudError && e.why === w;
const URL_ = 'https://server.test';

test('recovery code: random, forgiving, and it catches typing mistakes', async () => {
  const code = await C.newCode(); assert.match(code, /^[0-9A-HJKMNP-TV-Z]{28}$/); assert.notEqual(code, await C.newCode());
  assert.equal(C.showCode(code).split('-').length, 7);
  assert.equal(await C.readCode(` ${C.showCode(code).toLowerCase().replaceAll('0', 'o').replaceAll('1', 'l')} `), code);
  for (const bad of ['', code.slice(1), `${code}A`, 'hello']) assert.equal(await C.readCode(bad), null);
  let caught = 0, tried = 0;
  for (let i = 0; i < 28; i++) for (const c of 'A7Z') if (code[i] !== c) { tried++; if ((await C.readCode(code.slice(0, i) + c + code.slice(i + 1))) === null) caught++; }
  assert.ok(caught >= tried - 2, `${caught} of ${tried} single mistakes caught`);
});
test('sealed text opens only with the same code, and any change is noticed', async () => {
  const a = await C.keysOf(await C.newCode()), b = await C.keysOf(await C.newCode()); const plain = JSON.stringify({ note: 'Dinner ₹600 with Aman 🍕'.repeat(500) });
  const shut = await C.seal(plain, a);
  assert.ok(shut.length < plain.length / 5); assert.ok(!atob(shut.slice(3)).includes('Dinner')); assert.notEqual(shut, await C.seal(plain, a)); // never the same twice
  assert.equal(await C.unseal(shut, a), plain); await assert.rejects(C.unseal(shut, b));
  const mid = Math.floor(shut.length / 2); await assert.rejects(C.unseal(shut.slice(0, mid) + (shut[mid] === 'A' ? 'B' : 'A') + shut.slice(mid + 1), a));
  assert.ok(new Set([a.vault, a.token, b.vault, b.token]).size === 4);
});
test('server: saves, lists, gives back and deletes; and holds nothing readable', async () => {
  const { env, at } = setup(); const code = await C.newCode(), me = await C.keysOf(code), other = await C.keysOf(await C.newCode());
  await assert.rejects(C.listStored(URL_, me), why('missing'));
  await C.upload(URL_, me, 'first ₹1'); at.now += DAY; const { at: second } = await C.upload(URL_, me, 'second');
  assert.deepEqual((await C.listStored(URL_, me)).map((b) => b.at), [second, second - DAY]);
  assert.equal(await C.download(URL_, me, second - DAY), 'first ₹1');
  const all = JSON.stringify([env.sql.prepare('SELECT * FROM vaults').all(), env.sql.prepare('SELECT * FROM backups').all(), env.sql.prepare('SELECT * FROM visits').all()]);
  for (const secret of [code, me.token, 'first', 'second', '10.0.0.1']) assert.ok(!all.includes(secret), secret);
  // someone who knows the address but not the code
  const thief = { ...other, vault: me.vault };
  for (const act of [() => C.listStored(URL_, thief), () => C.download(URL_, thief, second), () => C.upload(URL_, thief, 'x')]) await assert.rejects(act(), why('missing'));
  await C.removeAll(URL_, thief); assert.equal((await C.listStored(URL_, me)).length, 2);
  await C.removeAll(URL_, me); await assert.rejects(C.listStored(URL_, me), why('missing')); await C.removeAll(URL_, me);
  assert.equal((env.sql.prepare('SELECT count(*) n FROM backups').get() as { n: number }).n, 0);
});
test('server: keeps the last five, and only the last five', async () => {
  const { at } = setup(); const me = await C.keysOf(await C.newCode()), other = await C.keysOf(await C.newCode()); await C.upload(URL_, other, 'mine');
  for (let i = 1; i <= 8; i++) { at.now += DAY; await C.upload(URL_, me, `day ${i}`); }
  const list = await C.listStored(URL_, me); assert.equal(list.length, 5); assert.equal(await C.download(URL_, me, list[4]!.at), 'day 4'); assert.equal((await C.listStored(URL_, other)).length, 1);
});
test('server: turns away other websites, junk, floods and huge files', async () => {
  const { env, at } = setup(); const me = await C.keysOf(await C.newCode()); await C.upload(URL_, me, 'a');
  await assert.rejects(C.upload(URL_, me, 'b'), why('busy')); at.now += 6000; await C.upload(URL_, me, 'b');
  at.origin = 'https://evil.example'; await assert.rejects(C.listStored(URL_, me), why('server')); at.origin = APP;
  const raw = (method: string, path: string, body?: string, headers: Record<string, string> = {}) => handle(new Request(URL_ + path, { method, headers: { origin: APP, authorization: `Bearer ${me.token}`, ...headers }, ...(body ? { body } : {}) }), env, at.now + 60_000);
  assert.equal((await raw('PUT', `/v1/${me.vault}`, '{"hello":"I am not encrypted at all, sorry"}')).status, 400);
  assert.equal((await raw('PUT', `/v1/${me.vault}`, `k1.${'A'.repeat(1_900_001)}`)).status, 413);
  for (const path of ['/v1/zz', `/v1/${me.vault}/1/2`, `/v1/${me.vault}'--`]) assert.equal((await raw('GET', path)).status, 404);
  const pre = await raw('OPTIONS', `/v1/${me.vault}`); assert.deepEqual([pre.status, pre.headers.get('access-control-allow-origin')], [204, APP]);
  assert.equal((await handle(new Request(`${URL_}/health`), env)).status, 200);
  at.ip = '10.9.9.9'; let made = 0; try { for (; made < 60; made++) await C.upload(URL_, await C.keysOf(await C.newCode()), 'x'); } catch (e) { assert.ok(why('busy')(e)); } assert.equal(made, 40);
  at.ip = '10.9.9.7'; const large = `k1.${'A'.repeat(1_800_000)}`; let sent = 0; for (; sent < 40; sent++) { at.now += 6000; const r = await handle(new Request(`${URL_}/v1/${me.vault}`, { method: 'PUT', body: large, headers: { origin: APP, authorization: `Bearer ${me.token}`, 'cf-connecting-ip': at.ip } }), env, at.now); if (r.status === 429) break; assert.equal(r.status, 200); } assert.equal(sent, 16);
  at.ip = '10.9.9.8'; await C.upload(URL_, await C.keysOf(await C.newCode()), 'x'); // others are not affected
});
test('server: the daily tidy-up forgets visitor marks and two-year-old backups', async () => {
  const { env, at } = setup(); const old = await C.keysOf(await C.newCode()), me = await C.keysOf(await C.newCode()); await C.upload(URL_, old, 'old'); at.now += 729 * DAY; await tidy(env, at.now); assert.equal((await C.listStored(URL_, old)).length, 1);
  await C.upload(URL_, me, 'new'); at.now += 2 * DAY; await tidy(env, at.now); await assert.rejects(C.listStored(URL_, old), why('missing')); assert.equal((await C.listStored(URL_, me)).length, 1);
  assert.equal((env.sql.prepare('SELECT count(*) n FROM visits').get() as { n: number }).n, 0);
});
test('server: when it is nearly full, people already here can still save', async () => {
  const { env, at } = setup(); const me = await C.keysOf(await C.newCode()); await C.upload(URL_, me, 'a'); const prepare = env.DB.prepare; at.now += DAY;
  env.DB.prepare = (sql) => { const wrap = (s: any): any => ({ ...s, bind: (...v: any[]) => wrap(s.bind(...v)), all: async () => { const r = await s.all(); r.meta.size_after = 450_000_000; return r; } }); return wrap(prepare(sql)); };
  await C.upload(URL_, me, 'b'); await assert.rejects(C.upload(URL_, await C.keysOf(await C.newCode()), 'c'), why('full'));
});

// ---------- attacks ----------
const hexes = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => x.toString(16).padStart(2, '0')).join('');
const body = (n: number) => `k1.${'A'.repeat(n - 3)}`;
const rows = (env: ReturnType<typeof localEnv>, sql: string) => Object.values(env.sql.prepare(sql).get() as object)[0] as number;
/** The database takes a moment to answer, as a real one does, so requests overlap. */
function slowly(env: ReturnType<typeof localEnv>, full = 0) {
  const { prepare, batch } = env.DB; const lag = () => new Promise((r) => setTimeout(r, 5 + Math.random() * 20));
  const wrap = (s: any): any => ({ ...s, real: s, bind: (...v: any[]) => wrap(s.bind(...v)), all: async () => { await lag(); const r = await s.all(); if (full) r.meta.size_after = full; return r; } });
  env.DB.prepare = (sql) => wrap(prepare(sql)); env.DB.batch = async (list: any[]) => { await lag(); return batch(list.map((s) => s.real)) as any; };
}
const send = (env: ReturnType<typeof localEnv>, vault: string, token: string, ip: string, text: string, now: number) => handle(new Request(`${URL_}/v1/${vault}`, { method: 'PUT', body: text, headers: { origin: APP, authorization: `Bearer ${token}`, 'cf-connecting-ip': ip } }), env, now);
const tally = (list: Response[]) => list.reduce<Record<number, number>>((t, r) => ({ ...t, [r.status]: (t[r.status] ?? 0) + 1 }), {});

test('attack: the daily limits hold when everything arrives at the same moment', async () => {
  const { env, at } = setup(); slowly(env);
  assert.deepEqual(tally(await Promise.all(Array.from({ length: 300 }, () => send(env, hexes(16), hexes(32), '10.0.0.1', body(100), at.now)))), { 200: 40, 429: 260 });
  assert.equal(rows(env, 'SELECT count(*) FROM vaults'), 40);
  const big = await Promise.all(Array.from({ length: 40 }, () => send(env, hexes(16), hexes(32), '10.0.0.2', body(1_500_000), at.now))); assert.equal(tally(big)[200], 20); // 30 million characters
});
test('attack: changing the free half of an IPv6 address gets no new allowance', async () => {
  assert.deepEqual(networks('203.0.113.9').map((n) => n.name), ['203.0.113.9']);
  assert.deepEqual(networks('2409:4073:0001:2::5'), [{ name: '2409:4073:1:2', times: 1 }, { name: '2409:4073:1/48', times: 10 }]);
  for (const same of ['2409:4073:1:2:aaaa:bbbb:cccc:dddd', '2409:4073:1:2::', '2409:4073:1:0002::1']) assert.deepEqual(networks(same), networks('2409:4073:1:2::5'));
  assert.equal(networks('2001:db8::1')[0]!.name, '2001:db8:0:0'); assert.equal(networks('::1')[0]!.name, '0:0:0:0'); assert.notEqual(networks('2409:4073:1:3::5')[0]!.name, networks('2409:4073:1:2::5')[0]!.name);
  const { env, at } = setup(); let let_in = 0;
  for (let i = 0; i < 120; i++) if ((await send(env, hexes(16), hexes(32), `2409:4073:1:2:${(i + 1).toString(16)}::1`, body(100), at.now)).status === 200) let_in++;
  assert.equal(let_in, 40);
  for (let i = 0; i < 700; i++) if ((await send(env, hexes(16), hexes(32), `2409:4073:1:${(i + 16).toString(16)}::1`, body(100), at.now)).status === 200) let_in++;
  assert.equal(let_in, 400); // a whole /48 network
  assert.equal((await send(env, hexes(16), hexes(32), '2409:4073:9:9::1', body(100), at.now)).status, 200);
});
test('attack: many saves by one person at once keep one, and never break', async () => {
  const { env, at } = setup(); slowly(env); const v = hexes(16), t = hexes(32);
  assert.deepEqual(tally(await Promise.all(Array.from({ length: 30 }, () => send(env, v, t, '10.0.0.3', body(200), at.now)))), { 200: 1, 429: 29 }); assert.equal(rows(env, 'SELECT count(*) FROM backups'), 1);
  // two keys racing for the same new address: one owner, and only the owner's backup
  const w = hexes(16), keys = [hexes(32), hexes(32)]; const race = await Promise.all(keys.map((k) => send(env, w, k, '10.0.0.4', body(200), at.now))); assert.equal(tally(race)[200], 1); assert.equal(rows(env, `SELECT count(*) FROM backups WHERE vault = '${w}'`), 1);
});
test('attack: a nearly full database cannot be filled up by people already in it', async () => {
  const { env, at } = setup(); const mine = [hexes(16), hexes(32)] as const, tiny = [hexes(16), hexes(32)] as const;
  for (let i = 0; i < 5; i++) { at.now += DAY; await send(env, ...mine, '10.0.0.5', body(100_000 + i), at.now); } await send(env, ...tiny, '10.0.0.6', body(100), at.now); slowly(env, 470_000_000); at.now += DAY;
  assert.equal((await send(env, ...tiny, '10.0.0.6', body(1_800_000), at.now)).status, 507);
  assert.equal((await send(env, hexes(16), hexes(32), '10.0.0.7', body(100), at.now)).status, 507);
  assert.equal((await send(env, ...mine, '10.0.0.5', body(120_000), at.now)).status, 200); assert.equal(rows(env, `SELECT count(*) FROM backups WHERE vault = '${mine[0]}'`), 2); // ordinary saves go on, with fewer copies
});
test('attack: hostile addresses, methods, keys and origins get nothing and break nothing', async () => {
  const { env, at } = setup(); const v = hexes(16), t = hexes(32), w = hexes(32); await send(env, v, t, '10.0.0.8', body(100), at.now); let n = 0;
  for (const path of [`/v1/${v}' OR '1'='1`, `/v1/${v}%27%20OR%201=1--`, `/v1/${v};DROP TABLE vaults`, `/v1/${v.toUpperCase()}x`, `/v1/${v}/`, `/v1//${v}`, `/v1/${v}/0 OR 1=1`, `/v1/${v}/999999999999999`, `/v1/${v}/-1`, '/v1/', '/robots.txt', '/.env', `/v1/${v}`, `/v1/${v}?x=1`])
    for (const method of ['GET', 'DELETE', 'POST', 'PATCH', 'PUT']) for (const auth of [undefined, `Bearer ${w}`, `bearer ${t}`, `Bearer ${t}${t}`, 'Basic x', "Bearer ' OR 1=1"]) for (const origin of [APP, `${APP}.evil.example`, 'https://evil.example', 'null', undefined]) {
      const r = await handle(new Request(URL_ + path, { method, headers: { ...(auth ? { authorization: auth } : {}), ...(origin ? { origin } : {}) }, ...(method === 'PUT' || method === 'POST' ? { body: body(100) } : {}) }), env, at.now + DAY);
      n++; assert.ok(r.status >= 400 && r.status < 500, `${method} ${path} ${auth} ${r.status}`); if (origin !== APP) assert.equal(r.headers.get('access-control-allow-origin'), null);
    }
  assert.ok(n > 2000); assert.equal(rows(env, 'SELECT count(*) FROM vaults'), 1); assert.equal(rows(env, 'SELECT count(*) FROM backups'), 1);
  for (const bad of ['', 'k1.', `k1.${'é'.repeat(100)}`, `${body(100)}\n`, `${body(100)}<script>`, JSON.stringify({ a: 'b' }).repeat(20)]) assert.equal((await send(env, hexes(16), hexes(32), '10.0.0.9', bad, at.now)).status, 400);
});
test('attack: a made-up backup file cannot freeze the app', () => {
  const make = (rule: object, entry: object = {}) => { const d = emptyData() as any; d.recurring = [{ id: 'r', name: 'x', amount: 1, categoryId: 'food', mode: 'upi', accountId: null, start: '2026-01-01', repeat: { unit: 'days', every: 28 }, paused: false, auto: true, createdAt: 1, processedThrough: null, ...rule }]; d.entries = [{ id: 'e', amount: 100, categoryId: 'food', note: '', mode: 'upi', accountId: null, date: '2026-01-01', createdAt: 1, recurringId: null, time: null, link: null, shares: [], paidBy: null, ...entry }]; return parseBackup(makeBackup(d)).ok; };
  assert.ok(make({})); assert.ok(make({ repeat: { unit: 'days', every: 3650 } }));
  for (const every of [1e15, 3651, 0, -1, 1.5]) assert.ok(!make({ repeat: { unit: 'days', every } }));
  assert.ok(!make({ start: '9999-12-31' })); assert.ok(!make({ processedThrough: '9999-12-31' })); assert.ok(!make({}, { date: '9999-12-31' })); assert.ok(!make({}, { amount: 1e308 }));
});

// ---------- the app's side ----------
import { contentOf, makeBackup, makeCloudBackup, parseBackup } from '../src/lib/backup.ts';
import { emptyData } from '../src/lib/defaults.ts';
import type { Cloud, Data } from '../src/lib/types.ts';
import { upSettings } from '../src/lib/upgrade.ts';

const cloud = (o: Partial<Cloud> = {}): Cloud => ({ code: 'SECRETCODE', every: 7, since: 0, last: null, print: null, ...o });
test('schedule: due by calendar day, and late only after three more', () => {
  const at = (day: string, time = '23:50') => new Date(`${day}T${time}:00`).getTime();
  assert.ok(C.isDue(cloud(), '2026-12-25'));
  const daily = cloud({ every: 1, last: at('2026-12-24') }); assert.ok(!C.isDue(daily, '2026-12-24')); assert.ok(C.isDue(daily, '2026-12-25')); // ten minutes later, but a new day
  const weekly = cloud({ last: at('2026-12-18', '00:05') }); assert.ok(!C.isDue(weekly, '2026-12-24')); assert.ok(C.isDue(weekly, '2026-12-25'));
  const slow = cloud({ every: 14, last: at('2026-12-18') }); assert.ok(!C.isDue(slow, '2026-12-31')); assert.ok(C.isDue(slow, '2027-01-01'));
  assert.ok(C.isDue(cloud({ last: at('2027-05-01') }), '2026-12-25')); // the phone's clock was set back
  assert.ok(!C.isLate(weekly, '2026-12-27')); assert.ok(C.isLate(weekly, '2026-12-28'));
  assert.ok(!C.isLate(cloud({ since: at('2026-12-24') }), '2026-12-26')); assert.ok(C.isLate(cloud({ since: at('2026-12-24') }), '2026-12-27'));
  assert.ok(!C.isOld(weekly, '2027-06-15')); assert.ok(C.isOld(weekly, '2027-06-16'));
});
test('a backup never holds the recovery code or the lock, and brings its schedule along', () => {
  const data: Data = emptyData(); data.settings.cloud = cloud({ every: 14 }); data.settings.lock = { pin: { salt: 'SALTY', hash: 'HASHY', rounds: 1 }, passkey: null, after: 0 };
  for (const text of [makeBackup(data), makeCloudBackup(data, 14), contentOf(data)]) for (const secret of ['SECRETCODE', 'SALTY', 'HASHY']) assert.ok(!text.includes(secret));
  const back = parseBackup(makeCloudBackup(data, 14)); assert.ok(back.ok && back.every === 14 && back.data.settings.cloud === null);
  const file = parseBackup(makeBackup(data)); assert.ok(file.ok && file.every === null);
  assert.equal(upSettings({}).cloud, null);
});
test('only a real change counts as something new to back up', () => {
  const a = emptyData(), b = structuredClone(a); b.settings.lastBackupAt = 5; b.settings.lastMode = 'cash'; b.settings.cloud = cloud(); assert.equal(contentOf(a), contentOf(b));
  b.people.push({ id: 'x', name: 'Aman', createdAt: 1, archived: false }); assert.notEqual(contentOf(a), contentOf(b));
});
test('made-up files that would freeze or overflow the app are refused', async () => {
  const { emptyData } = await import('../src/lib/defaults.ts'); const { makeBackup, parseBackup } = await import('../src/lib/backup.ts'); const L = await import('../src/lib/bills.ts'); const { monthLabel } = await import('../src/lib/dates.ts');
  const rule = (unit: string, every: number, start: string, id = 'r') => ({ id, name: 'x', amount: 100, categoryId: 'food', mode: 'upi', accountId: null, start, repeat: { unit, every }, paused: false, createdAt: 1, auto: true, processedThrough: null });
  const big = { id: 'a', amount: 1e12, categoryId: 'food', note: '', mode: 'upi', accountId: null, date: '2026-12-25', createdAt: 1, time: '10:00', recurringId: null, link: null, shares: [], paidBy: null };
  const read = (o: object) => parseBackup(makeBackup({ ...emptyData(), ...o } as never));
  assert.ok(!read({ recurring: [rule('year', 3650, '2020-01-01')] }).ok); assert.ok(!read({ recurring: Array.from({ length: 50 }, (_, i) => rule('days', 1, '1970-01-01', `r${i}`)) }).ok);
  assert.ok(read({ recurring: [rule('year', 10, '2020-01-01'), rule('days', 1, '2021-01-01', 'b')] }).ok);
  assert.ok(!read({ entries: Array.from({ length: 9500 }, (_, i) => ({ ...big, id: `e${i}` })) }).ok); assert.ok(!read({ entries: [{ ...big, amount: 1e12 + 1 }] }).ok);
  assert.ok(!parseBackup(' '.repeat(60_000_001)).ok);
  // An expense whose id says it was added for a day that doesn't exist. Counting towards that day would never end.
  for (const end of ['l:99-99-99', 'zzzz-zz-zz', '9999-12-31', '']) {
    const got = read({ recurring: [rule('month', 1, '2026-01-31')], entries: [{ ...big, amount: 9, id: `bill:r:${end}`, recurringId: 'r' }] }); assert.ok(got.ok);
    const { recurring, entries } = got.data; assert.equal(L.statusOf(recurring[0]!, entries, '2026-12-25').state, 'overdue'); assert.equal(L.targetOf(recurring[0]!, '2026-12-25', entries).due.length, 10);
    for (const m of ['2026-12', '2027-01']) for (const b of L.billsIn(m, got.data, '2026-12-25')) assert.ok(monthLabel(b.date.slice(0, 7)));
  }
  const looks = read({ accounts: [{ id: 'c', name: 'C', kind: 'credit', order: 0, archived: false, opening: null, card: { limit: null, statementDay: null, dueDay: null, look: 'ocean' } }, { id: 'd', name: 'D', kind: 'credit', order: 1, archived: false, opening: null, card: { limit: null, statementDay: null, dueDay: null, look: '"><b>' } }] });
  assert.ok(looks.ok); assert.deepEqual(looks.data.accounts.map((a) => a.card!.look), ['ocean', undefined]);
});
test('jumping ahead finds the same dates as counting from the start', async () => {
  const R = await import('../src/lib/recurring.ts'); const { addDays } = await import('../src/lib/dates.ts'); let r = 11; const roll = (n: number) => { r = (r * 1103515245 + 12345) % 2147483648; return Math.floor((r / 2147483648) * n); };
  for (let i = 0; i < 3000; i++) {
    const unit = (['days', 'week', 'month', 'year'] as const)[roll(4)]!, s = { start: addDays('1990-01-31', roll(13000)), repeat: { unit, every: 1 + roll(unit === 'days' ? 90 : 6) } };
    const after = addDays(s.start, roll(9000) - 200), through = addDays(after, roll(500)); const all: string[] = []; for (let n = 0; ; n++) { const d = R.dueDate(s, n); all.push(d); if (d > through) break; }
    assert.deepEqual(R.dueBetween(s, after, through), all.filter((d) => d > after && d <= through)); assert.equal(R.nextDue(s, through), all.at(-1));
  }
});
test('the proof of ownership is never handed on to another address', async () => {
  const { listStored, keysOf, newCode } = await import('../src/lib/cloud.ts'); const was = globalThis.fetch; let how: RequestInit | undefined;
  globalThis.fetch = (async (_: string, init: RequestInit) => { how = init; return new Response('{"backups":[]}'); }) as never;
  try { await listStored('https://x', await keysOf(await newCode())); } finally { globalThis.fetch = was; }
  assert.equal(how?.redirect, 'error');
});
