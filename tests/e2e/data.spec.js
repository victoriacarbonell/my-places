// Photos, backups and importing Google Maps lists.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test, expect, seed, stored, closeSheet, freshPage, CATS } from '../support/fixtures.js';

const fixture = (name) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));

/** Keys of the photos kept in the browser's database. */
const photoKeys = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open('mis-sitios', 1);
        open.onsuccess = () => {
          const keys = open.result.transaction('photos').objectStore('photos').getAllKeys();
          keys.onsuccess = () => resolve(keys.result);
        };
      }),
  );

test.use({ acceptDownloads: true });

test('adds photos, chooses the cover, removes one, and keeps them in a backup', async ({
  page,
  browser,
}, info) => {
  await seed(page, {
    cats: CATS,
    places: [{ id: 'a', name: 'Casa Pepe', cat: 'rest', status: 'been', created: 1 }],
  });
  await page.goto('/');
  await page.click('.seg [data-view=list]');
  await page.click('[data-id=a]');
  await page.click('[data-act=edit]');
  await page.setInputFiles('#f-photo', [fixture('red.jpg'), fixture('green.jpg'), fixture('blue.jpg')]);
  await expect(page.locator('.phi')).toHaveCount(3);
  await page.click('[data-cv="2"]');
  await page.click('[data-rm="1"]');
  await expect(page.locator('.phi')).toHaveCount(2);
  await page.click('#f button[type=submit]');
  await expect.poll(async () => (await stored(page)).places[0].photos.length).toBe(2);
  await expect.poll(async () => (await photoKeys(page)).length).toBe(2);
  await page.click('[data-id=a]');
  await expect(page.locator('.hero.gal img')).toHaveCount(2);
  await closeSheet(page);

  await page.click('#setBtn');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#s-exp')]);
  const backup = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(Object.keys(backup.photos)).toHaveLength(2);

  // Another device restores it, photos included.
  const other = await freshPage(browser);
  await seed(other, null);
  await other.goto('/');
  await other.setInputFiles('#impFile', await download.path());
  await expect
    .poll(async () => (await stored(other)).places.map((p) => [p.name, p.photos.length]))
    .toEqual([['Casa Pepe', 2]]);
  expect(await photoKeys(other)).toHaveLength(2);

  // A backup from the version with one photo per place, keyed by the place id.
  const legacy = info.outputPath('legacy.json');
  const jpeg = 'data:image/jpeg;base64,' + (await readFile(fixture('red.jpg'))).toString('base64');
  await writeFile(
    legacy,
    JSON.stringify({ places: [{ id: 'z', name: 'Viejo', cat: 'otro', photoV: 5 }], photos: { z: jpeg } }),
  );
  await other.setInputFiles('#impFile', legacy);
  await expect
    .poll(async () => (await stored(other)).places.find((p) => p.id === 'z')?.photos)
    .toEqual(['z']);
  await other.context().close();
});

test('refuses a file that is not a backup', async ({ page }, info) => {
  await seed(page, { cats: CATS, places: [] });
  await page.goto('/');
  const bad = info.outputPath('bad.json');
  await writeFile(bad, '{"hello": "world"');
  await page.setInputFiles('#impFile', bad);
  await expect(page.locator('#toast')).not.toBeEmpty();
  expect((await stored(page)).places).toEqual([]);
});

test('imports Google Maps lists from a Takeout zip, once', async ({ page }) => {
  // Photon finds "Casa Pepe" and "Bar Fav" by name; for "Sitio Raro" it answers something else.
  await page.route(/photon/, (route) => {
    const q = new URL(route.request().url()).searchParams.get('q');
    const name = q === 'Casa Pepe' || q === 'Bar Fav' ? q : 'Otra Cosa Distinta';
    const feature = {
      type: 'Feature',
      geometry: { coordinates: [-1.131, 37.991] },
      properties: { name, osm_key: 'amenity', osm_value: 'restaurant', city: 'Murcia' },
    };
    return route.fulfill({ json: { features: [feature] } });
  });
  await seed(page, { cats: CATS, places: [] });
  await page.goto('/');
  await page.setInputFiles('#gmFile', fixture('takeout.zip'));
  await expect(page.locator('.gml')).toHaveCount(3);
  await page.click('#gm-go');
  await expect
    .poll(async () => (await stored(page)).places.map((p) => p.name).sort(), { timeout: 15000 })
    .toEqual(['Bar Fav', 'Casa Pepe', 'Con Coords', 'Estrella', 'Sitio Raro']);
  const places = (await stored(page)).places;
  const byName = Object.fromEntries(places.map((p) => [p.name, p]));
  expect(byName['Casa Pepe']).toMatchObject({ notes: 'Croquetas, muy buenas', lat: 37.991 });
  expect(byName['Con Coords']).toMatchObject({ lat: 37.98, lng: -1.12 });
  expect(byName['Sitio Raro'].lat ?? null).toBeNull(); // a name that does not match is not placed
  expect(byName['Bar Fav'].status).toBe('been'); // from the Favourites list

  await page.setInputFiles('#gmFile', fixture('takeout.zip'));
  await page.click('#gm-go');
  await expect(page.locator('#toast')).toContainText(/ya/i);
  expect((await stored(page)).places).toHaveLength(5);
});
