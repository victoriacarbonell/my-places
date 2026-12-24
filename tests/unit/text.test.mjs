import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareText, firstChar, normName, sameName } from '../../js/core/text.js';

test('normName ignores capitals, accents and symbols', () => {
  assert.equal(normName('  Café  Pepe!'), 'cafe pepe');
  assert.equal(normName('Ñandú—Bar'), 'nandu bar');
  assert.equal(normName(null), '');
});

test('sameName matches the same place written differently', () => {
  assert.ok(sameName('La Trastienda Vintage', 'trastienda vintage'));
  assert.ok(sameName('Bar Pepe - Madrid', 'Bar Pepe'));
  assert.ok(!sameName('Bar Pepe', 'Café Luna'));
  assert.ok(!sameName('', 'Bar Pepe'));
});

test('firstChar keeps emoji made of several code points whole', () => {
  assert.equal(firstChar('👍🏽 ok'), '👍🏽');
  assert.equal(firstChar('🏳️‍🌈'), '🏳️‍🌈');
  assert.equal(firstChar('  a'), 'a');
  assert.equal(firstChar(''), '');
});

test('compareText compares code units, so the order is the same on every device', () => {
  assert.deepEqual(['b', 'Á', 'a', '2026-01-02', '2026-01-10'].sort(compareText), [
    '2026-01-02',
    '2026-01-10',
    'a',
    'b',
    'Á',
  ]);
  assert.equal(compareText('a', 'a'), 0);
});
