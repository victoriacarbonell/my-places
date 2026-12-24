import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPoint, cleanTags, isoDay, num, str } from '../../js/core/clean.js';

test('str trims, cuts and refuses what is not a string', () => {
  assert.equal(str('  hola  ', 10), 'hola');
  assert.equal(str('abcdef', 3), 'abc');
  assert.equal(str(42, 10), '');
  assert.equal(str({ toString: () => 'x' }, 10), '');
});

test('num only takes finite numbers in range', () => {
  assert.equal(num(3, 0, 5), 3);
  assert.equal(num(6, 0, 5), null);
  assert.equal(num(NaN, 0, 5), null);
  assert.equal(num(Infinity, 0, Infinity), null);
  assert.equal(num('3', 0, 5), null);
});

test('isoDay only takes YYYY-MM-DD', () => {
  assert.equal(isoDay('2026-05-01'), '2026-05-01');
  assert.equal(isoDay('1/5/2026'), '');
  assert.equal(isoDay('2026-05-01<script>'), '');
});

test('cleanTags keeps the strings among the first 15 values, of 30 characters at most', () => {
  const tags = cleanTags(['a', 3, '', 'x'.repeat(40), ...Array(20).fill('t')]);
  assert.equal(tags.length, 13);
  assert.equal(tags[0], 'a');
  assert.equal(tags[1].length, 30);
  assert.deepEqual(cleanTags('terrace'), []);
});

test('cleanPoint needs both coordinates valid', () => {
  assert.deepEqual(cleanPoint(40.4, -3.7), { lat: 40.4, lng: -3.7 });
  assert.deepEqual(cleanPoint(95, -3.7), { lat: null, lng: null });
  assert.deepEqual(cleanPoint(40.4, null), { lat: null, lng: null });
});
