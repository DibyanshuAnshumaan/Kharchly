import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stuttered } from '../src/lib/smooth.ts';

const every = (ms: number, n = 24) => Array.from({ length: n }, () => ms);
test('a smooth phone is never blamed', () => {
  assert.equal(stuttered(every(16.7), 16.7), false);
  assert.equal(stuttered(every(8.3, 48), 8.3), false);
  assert.equal(stuttered([140, 60, ...every(16.7)], 16.7), false); // slow only while the new screen was put together
  assert.equal(stuttered([20, 17, ...every(16.7, 8), 50, ...every(16.7, 8), 50, ...every(16.7, 4)], 16.7), false); // two hiccups
});
test('an iPhone saving its battery runs at half speed all the time, and that is fine', () => assert.equal(stuttered(every(33.3, 12), 33.3), false));
test('a phone that keeps missing frames is noticed, even a very slow one', () => {
  assert.equal(stuttered(every(33.3, 12), 16.7), true);
  assert.equal(stuttered(every(70, 6), 16.7), true);
});
test('says nothing when there is too little to judge, or the phone was away', () => {
  assert.equal(stuttered(every(50, 4), 16.7), false);
  assert.equal(stuttered([16, 16, ...every(50, 6), 3000], 16.7), false);
});
