// What is new in 2.1.0
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeBackup, parseBackup } from '../src/lib/backup.ts';
import { showTimesIn, timeText } from '../src/lib/dates.ts';
import { emptyData } from '../src/lib/defaults.ts';
import { browserOf, deviceWord, osOf } from '../src/lib/device.ts';
import { cleanHome, defaultHome, moveRow } from '../src/lib/home.ts';
import { upSettings } from '../src/lib/upgrade.ts';

test('the 12-hour clock, noon and midnight included', () => {
  showTimesIn('12');
  assert.deepEqual(['00:05', '09:30', '12:00', '12:45', '20:32'].map(timeText), ['12:05 am', '9:30 am', '12:00 pm', '12:45 pm', '8:32 pm']);
  showTimesIn('24');
  assert.equal(timeText('20:32'), '20:32');
});
test('Home keeps the order and choices, whatever it is given', () => {
  assert.deepEqual(cleanHome(undefined), defaultHome());
  assert.deepEqual(cleanHome('junk'), defaultHome());
  const mine = cleanHome([{ id: 'goals', on: true }, { id: 'graph', on: false }, { id: 'goals', on: false }, { id: 'weather', on: true }, null, 7]);
  assert.deepEqual(mine.slice(0, 2), [{ id: 'goals', on: true }, { id: 'graph', on: false }]);
  assert.equal(mine.length, defaultHome().length); // nothing twice, nothing missing, nothing unknown
  assert.equal(new Set(mine.map((r) => r.id)).size, mine.length);
});
test('moving a row up, down and nowhere', () => {
  assert.deepEqual(moveRow(['a', 'b', 'c', 'd'], 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(moveRow(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(moveRow(['a', 'b'], 1, 1), ['a', 'b']);
});
test('settings from an older version get the new choices without losing the old ones', () => {
  const s = upSettings({ key: 'settings', theme: 'dark', openToAdd: true, budgets: [{ from: '2026-12', amount: 2_200_000 }] });
  assert.deepEqual([s.theme, s.openToAdd, s.budgets[0]!.amount, s.accent, s.clock, s.hero, s.remember, s.phone.effects], ['dark', true, 2_200_000, 'indigo', '24', 'safe', true, 'auto']);
});
test('a backup keeps the look, and leaves out what suits only this phone', () => {
  const d = emptyData();
  d.settings = { ...d.settings, accent: 'rose', clock: '12', hero: 'left', remember: false, home: moveRow(defaultHome(), defaultHome().length - 1, 0), phone: { effects: 'light', text: 'larger', buzz: true } };
  const back = parseBackup(makeBackup(d));
  assert.ok(back.ok);
  const s = back.data.settings;
  assert.deepEqual([s.accent, s.clock, s.hero, s.remember, s.home[0]!.id], ['rose', '12', 'left', false, 'goals']);
  assert.deepEqual(s.phone, { effects: 'auto', text: 'standard', buzz: false });
  const odd = JSON.parse(makeBackup(d)); Object.assign(odd.data.settings, { accent: 'url(x)', clock: 9, hero: {}, home: 'x' });
  const safe = parseBackup(JSON.stringify(odd));
  assert.ok(safe.ok);
  assert.deepEqual([safe.data.settings.accent, safe.data.settings.clock, safe.data.settings.hero, safe.data.settings.home], ['indigo', '24', 'safe', defaultHome()]);
});
test('knows the phone and the browser it is in', () => {
  const pixel = 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
  assert.equal(osOf(pixel), 'android'); assert.equal(deviceWord('android', pixel), 'phone'); assert.equal(browserOf(pixel), 'chrome');
  assert.equal(deviceWord('android', pixel.replace('Mobile ', '')), 'tablet');
  for (const pc of ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)']) assert.equal(deviceWord(osOf(pc), pc), 'computer');
  assert.equal(browserOf(pixel.replace('; K)', '; K; wv)')), 'inside');
  assert.equal(browserOf(pixel.replace('Chrome/', 'SamsungBrowser/29.0 Chrome/')), 'samsung');
  assert.equal(osOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', true), 'ipad');
  assert.equal(osOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)'), 'iphone');
});
