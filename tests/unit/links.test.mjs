import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseGmaps, splitPaste, splitSocial } from '../../js/io/links.js';

test('parseGmaps reads the place and its coordinates from a full link', () => {
  const url = 'https://www.google.com/maps/place/Caf%C3%A9+Luna/@40.41,-3.70,17z/data=!3d40.4168!4d-3.7038';
  assert.deepEqual(parseGmaps(url), { lat: 40.4168, lng: -3.7038, name: 'Café Luna' });
});

test('parseGmaps reads searches, and does not take coordinates for a name', () => {
  assert.deepEqual(parseGmaps('https://maps.google.com/?q=40.1,-3.2'), { lat: 40.1, lng: -3.2 });
  assert.deepEqual(parseGmaps('https://www.google.com/maps/search/?api=1&query=Bar+Pepe'), {
    name: 'Bar Pepe',
  });
  assert.deepEqual(parseGmaps('https://maps.app.goo.gl/abc123'), {});
  assert.deepEqual(parseGmaps('https://www.google.com/maps/place/%E0%A4%A/'), {}); // a broken escape
});

test('splitPaste separates what the share sheet copies', () => {
  assert.deepEqual(splitPaste('Bar Pepe\nCalle Mayor 1\nhttps://maps.app.goo.gl/x1 '), {
    url: 'https://maps.app.goo.gl/x1',
    name: 'Bar Pepe',
    hint: 'Calle Mayor 1',
  });
  assert.deepEqual(splitPaste('Bar Pepe · Madrid https://maps.app.goo.gl/x1'), {
    url: 'https://maps.app.goo.gl/x1',
    name: 'Bar Pepe',
    hint: 'Madrid',
  });
  assert.equal(splitPaste('no link here'), null);
});

test('splitSocial takes the video link out of shared text', () => {
  assert.deepEqual(splitSocial('Mira esto https://www.instagram.com/reel/abc/ https://maps.app.goo.gl/x'), {
    social: 'https://www.instagram.com/reel/abc/',
    rest: 'Mira esto   https://maps.app.goo.gl/x',
  });
  assert.deepEqual(splitSocial('https://maps.app.goo.gl/x'), {
    social: '',
    rest: 'https://maps.app.goo.gl/x',
  });
});
