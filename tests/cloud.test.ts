import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as C from '../src/lib/cloud.ts';
import { localEnv } from '../server/local.ts';
import { handle, tidy } from '../server/worker.ts';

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
