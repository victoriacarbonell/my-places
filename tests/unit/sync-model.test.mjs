import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sig, stamp } from '../../js/core/changes.js';
import { emptySync } from '../../js/core/defaults.js';
import { nearestOrder, planRoute } from '../../js/core/plans.js';

test('sig ignores the update time, working fields and key order', () => {
  assert.equal(sig({ a: 1, b: 2, updated: 5, _h: 1 }), sig({ b: 2, a: 1 }));
  assert.notEqual(sig({ a: 1 }), sig({ a: 2 }));
});

test('stamp gives a new time only to what changed, and forgets what was deleted', () => {
  const d = {
    places: [{ id: 'p1', name: 'A', created: 10 }],
    cats: [{ id: 'c1' }],
    plans: [],
    sync: emptySync(),
  };
  stamp(d, 100);
  assert.equal(d.places[0].updated, 10); // new here: keeps the time it was made
  assert.equal(d.cats[0].updated, 0); // a new type loses to the cloud's
  stamp(d, 200);
  assert.equal(d.places[0].updated, 10); // nothing changed
  d.places[0].name = 'B';
  stamp(d, 300);
  assert.equal(d.places[0].updated, 300);
  d.places = [];
  stamp(d, 400);
  assert.deepEqual(d.sync.seen.p, {});
});

test('nearestOrder goes to the closest stop each time, places without location last', () => {
  const a = { id: 'a', lat: 40, lng: 0 },
    b = { id: 'b', lat: 40.3, lng: 0 },
    c = { id: 'c', lat: 40.1, lng: 0 },
    x = { id: 'x', lat: null };
  assert.deepEqual(
    nearestOrder([b, x, a, c]).map((p) => p.id),
    ['b', 'c', 'a', 'x'],
  );
});

test('planRoute ends at the last stop and goes through the others', () => {
  const url = planRoute([{ lat: 1, lng: 2 }, { lat: null }, { lat: 3, lng: 4 }]);
  assert.equal(
    url,
    'https://www.google.com/maps/dir/?api=1&destination=3,4&waypoints=' + encodeURIComponent('1,2'),
  );
  assert.equal(planRoute([{ lat: null }]), '');
});
