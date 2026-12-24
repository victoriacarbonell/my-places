import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SHARE, packShare, readShare, shareData, unpackShare } from '../../js/io/share-code.js';

const place = {
  name: 'Bar Pepe',
  cat: 'bar',
  lat: 40.4,
  lng: -3.7,
  city: 'Madrid',
  notes: 'Las bravas',
  rating: 4,
  tags: ['terraza'],
  price: 2,
};

test('a shared link brings the places back, without notes or stars unless chosen', async () => {
  const code = await packShare(shareData([place], 'Ana', '', { notes: false, rate: false }));
  assert.match(code, /^z[\w-]+$/);
  const { by, plan, places } = readShare(await unpackShare(code));
  assert.equal(by, 'Ana');
  assert.equal(plan, '');
  assert.equal(places.length, 1);
  assert.deepEqual(
    { ...places[0], c: undefined },
    {
      name: 'Bar Pepe',
      c: undefined,
      lat: 40.4,
      lng: -3.7,
      address: '',
      city: 'Madrid',
      region: '',
      country: '',
      gmaps: '',
      web: '',
      source: '',
      notes: '',
      rating: 0,
      hours: '',
      tags: ['terraza'],
      price: 2,
      dishes: '',
      starts: '',
      ends: '',
    },
  );
  assert.ok(places[0].c.name);
});

test('notes, stars and the plan name travel when chosen', async () => {
  const data = shareData([place], 'Ana', 'Sábado', { notes: true, rate: true });
  const shared = readShare(await unpackShare(await packShare(data)));
  assert.equal(shared.plan, 'Sábado');
  assert.equal(shared.places[0].notes, 'Las bravas');
  assert.equal(shared.places[0].rating, 4);
});

test('readShare checks everything that comes from someone else', () => {
  assert.throws(() => readShare({ v: 2, p: [] }), /format/);
  assert.throws(() => readShare(null), /format/);
  const many = Array.from({ length: MAX_SHARE + 5 }, (_, i) => ['P' + i, 0, 91, 0]);
  const { places } = readShare({ v: 1, c: [['x'.repeat(99), '🍕🍕']], p: [...many, 'not a place', ['', 0]] });
  assert.equal(places.length, MAX_SHARE);
  assert.equal(places[0].c.name.length, 60);
  assert.equal(places[0].c.emoji, '🍕');
  assert.equal(places[0].lat, null); // 91 is not a latitude
});

test('unpackShare refuses unknown formats and links that inflate too much', async () => {
  await assert.rejects(unpackShare('xabc'), /format/);
  const huge = await packShare({ v: 1, p: [], pad: 'a'.repeat(3e6) });
  await assert.rejects(unpackShare(huge), /too big/);
});
