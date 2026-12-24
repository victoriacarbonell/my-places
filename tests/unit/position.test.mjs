import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dist, fmtD } from '../../js/core/position.js';

test('dist gives kilometres between two points', () => {
  const km = dist({ lat: 40.4168, lng: -3.7038 }, { lat: 41.3874, lng: 2.1686 }); // Madrid–Barcelona
  assert.ok(km > 500 && km < 510, String(km));
});

test('fmtD writes distances the Spanish way (the unit tests run in Spanish)', () => {
  assert.equal(fmtD(0.25), '250 m');
  assert.equal(fmtD(2), '2,0 km');
  assert.equal(fmtD(12.6), '13 km');
  assert.equal(fmtD(1234), '1234 km');
});
