// Saving, finding, editing and deleting places.
import { test, expect, seed, stored, toast, closeSheet, CATS } from '../support/fixtures.js';

const PHOTO =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
const now = Date.now();
const PLACES = [
  {
    id: 'a',
    name: 'Casa Pepe',
    cat: 'rest',
    rating: 4,
    status: 'been',
    visited: '2026-11-03',
    again: 'yes',
    who: 'Laura',
    notes: 'Pide croquetas',
    lat: 37.991,
    lng: -1.131,
    city: 'Murcia',
    hours: 'Mo-Su 00:00-23:59',
    photos: ['a'],
    created: now - 5000,
  },
  {
    id: 'b',
    name: 'Café Luz',
    cat: 'cafe',
    status: 'want',
    who: 'Laura',
    lat: 37.992,
    lng: -1.129,
    city: 'Murcia',
    created: now - 4000,
  },
  {
    id: 'c',
    name: 'Lejano',
    cat: 'otro',
    status: 'want',
    lat: 40.4,
    lng: -3.7,
    city: 'Madrid',
    created: now - 3000,
  },
];

test.use({
  geolocation: { latitude: 37.99, longitude: -1.13 },
  permissions: ['geolocation', 'clipboard-read', 'clipboard-write'],
});

test.beforeEach(async ({ page }) => {
  await seed(page, { cats: CATS, places: PLACES });
  await page.addInitScript((photo) => {
    const open = indexedDB.open('mis-sitios', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('photos');
    open.onsuccess = () =>
      open.result.transaction('photos', 'readwrite').objectStore('photos').put(photo, 'a');
  }, PHOTO);
  await page.goto('/');
});

test('lists the places to visit near me, and only those', async ({ page }) => {
  await page.click('#nearBtn');
  await expect(page.locator('#n-list b')).toHaveText(['Café Luz']); // Casa Pepe: been there; Lejano: in Madrid
});

test('groups the list by who recommended each place', async ({ page }) => {
  await page.click('.seg [data-view=list]');
  await page.selectOption('#sortSel', 'who');
  await expect(page.locator('#cards .grp').first()).toContainText('Laura');
});

test('shows a place with its diary, and finds the others from the same person', async ({ page }) => {
  await page.click('.seg [data-view=list]');
  await page.click('[data-id=a]');
  await expect(page.locator('#sheet h2')).toHaveText('Casa Pepe');
  await expect(page.locator('#sheet .diary')).toContainText('Sí');
  await page.click('#d-who');
  await expect(page.locator('#q')).toHaveValue('Laura');
  await expect(page.locator('#cards .card b')).toHaveText(['Café Luz', 'Casa Pepe']);
});

test('shows the photos in the album', async ({ page }) => {
  await page.click('.seg [data-view=album]');
  await expect(page.locator('#acount')).toHaveText('1 foto');
  await expect(page.locator('#album li.grp')).toHaveText(['Noviembre de 2026']);
  await expect(page.locator('#album')).toContainText('Casa Pepe');
});

test('fills the reel link in when an Instagram link is pasted', async ({ page }) => {
  await page.click('#addBtn');
  await page.evaluate(() => navigator.clipboard.writeText('https://www.instagram.com/reel/ABC123/?igsh=xyz'));
  await page.click('#f-paste');
  await expect(page.locator('#f-source')).toHaveValue(/instagram\.com\/reel\/ABC123/);
  await page.click('#f-status [data-status=been]');
  await expect(page.locator('#f-diary')).toBeVisible();
});

test('adds, edits and deletes a place', async ({ page }) => {
  await page.click('#addBtn');
  await page.fill('#f-name', 'Taberna Nueva');
  await page.fill('#f-city', 'Murcia');
  await page.click('#f button[type=submit]');
  await expect.poll(async () => (await stored(page)).places.map((p) => p.name)).toContain('Taberna Nueva');
  const { id } = (await stored(page)).places.find((p) => p.name === 'Taberna Nueva');

  await page.click('.seg [data-view=list]');
  await page.click(`[data-id="${id}"]`);
  await page.click('#sheet [data-act=edit]');
  await page.fill('#f-name', 'Taberna Renovada');
  await page.click('#f button[type=submit]');
  await expect
    .poll(async () => (await stored(page)).places.find((p) => p.id === id).name)
    .toBe('Taberna Renovada');

  await page.click(`[data-id="${id}"]`);
  await page.click('#sheet [data-act=del]');
  await expect(page.locator('#sheet [data-act=del]')).toHaveText('Toca otra vez para borrar');
  await page.click('#sheet [data-act=del]');
  await expect.poll(async () => (await stored(page)).places.some((p) => p.id === id)).toBe(false);
});

test('will not save a place without a name', async ({ page }) => {
  await page.click('#addBtn');
  await page.click('#f button[type=submit]');
  await expect.poll(() => toast(page)).not.toBe('');
  expect((await stored(page)).places).toHaveLength(3);
  await closeSheet(page);
});
