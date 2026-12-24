// Filters, search, places with dates and calendar files.
import { readFile } from 'node:fs/promises';
import { test, expect, seed, stored, toast, closeSheet, day, CATS } from '../support/fixtures.js';

const PLACES = [
  {
    id: 'r1',
    name: 'Asador Paco',
    cat: 'rest',
    status: 'want',
    tags: ['terraza', 'admite perros'],
    price: 3,
    lat: 37.991,
    lng: -1.131,
    city: 'Murcia',
    country: 'España',
    hours: '24/7',
    created: 5,
  },
  {
    id: 'c1',
    name: 'Café Luna',
    cat: 'cafe',
    status: 'been',
    again: 'yes',
    rating: 5,
    tags: ['Terraza'],
    price: 1,
    lat: 37.992,
    lng: -1.129,
    city: 'Murcia',
    country: 'España',
    created: 4,
  },
  {
    id: 'c2',
    name: 'Café Cerrado',
    cat: 'cafe',
    status: 'want',
    lat: 37.993,
    lng: -1.128,
    city: 'Murcia',
    hours: 'Mo-Su off',
    created: 3,
  },
  {
    id: 'm1',
    name: 'Mercadillo de Navidad',
    cat: 'otro',
    status: 'want',
    starts: day(-10),
    ends: day(3),
    lat: 37.99,
    lng: -1.13,
    city: 'Murcia',
    created: 6,
  },
  {
    id: 'm2',
    name: 'Expo pasada',
    cat: 'otro',
    status: 'want',
    starts: day(-40),
    ends: day(-2),
    lat: 37.99,
    lng: -1.13,
    city: 'Murcia',
    created: 7,
  },
];
const names = (page) => page.locator('#cards .card b');

test.use({
  geolocation: { latitude: 37.99, longitude: -1.13 },
  permissions: ['geolocation'],
  acceptDownloads: true,
});

test.beforeEach(async ({ page }) => {
  await seed(page, {
    cats: CATS,
    places: PLACES,
    plans: [{ id: 'pl1', name: 'Sábado', date: day(5), items: ['r1', 'c1'] }],
  });
  await page.goto('/');
  await page.click('.seg [data-view=list]');
});

test('filters by several types at once', async ({ page }) => {
  await page.click('#catBtn');
  await page.click('#sheet [data-cat=rest]');
  await page.click('#sheet [data-cat=cafe]');
  await closeSheet(page);
  await expect(names(page)).toHaveText(['Asador Paco', 'Café Luna', 'Café Cerrado']);
});

test('filters by tags (all of them, any case), price and rating', async ({ page }) => {
  await page.click('#catBtn');
  await page.click('#c-tags [data-t=terraza]');
  await expect(page.locator('#c-done')).toContainText('2');
  await page.click('#c-tags [data-t="admite perros"]');
  await expect(page.locator('#c-done')).toContainText('1');
  await page.click('#c-tags [data-t="admite perros"]');
  await page.click('#c-price [data-p="1"]');
  await page.click('#c-rate [data-r="4"]');
  await closeSheet(page);
  await expect(names(page)).toHaveText(['Café Luna']);
  await page.click('#catBtn');
  await page.click('#c-clear');
  await closeSheet(page);
  await expect(names(page)).toHaveCount(PLACES.length);
});

test('search also looks in the tags', async ({ page }) => {
  await page.fill('#q', 'perros');
  await expect(names(page)).toHaveText(['Asador Paco']);
});

test('warns on the map about what is only on for a few more days', async ({ page }) => {
  await page.click('.seg [data-view=map]');
  await expect(page.locator('#soonChip')).toContainText('Mercadillo de Navidad · acaba en 3 días');
  await page.click('#soonChip span');
  await expect(page.locator('#so-list .card b')).toHaveText(['Mercadillo de Navidad']);
  await expect(page.locator('#so-list')).not.toContainText('Expo pasada');
  await closeSheet(page);
  await page.click('#soonChip [data-x]');
  await expect(page.locator('#soonChip')).toBeHidden();
});

test('saves tags, price, dishes and dates, and refuses an end before the start', async ({ page }) => {
  await page.click('#addBtn');
  await page.fill('#f-name', 'Taberna Nueva');
  await page.fill('#f-tag', 'vistas al mar');
  await page.press('#f-tag', 'Enter');
  await page.click('.sugg [data-at="terraza"]');
  await expect(page.locator('.tagbox .chip')).toHaveCount(2);
  await page.click('#f-price [data-pr="2"]');
  await page.fill('#f-dishes', 'Pulpo y arroz');
  await page.check('#f-dated');
  await page.fill('#f-starts', day(2));
  await page.fill('#f-ends', day(1));
  await page.click('#f button[type=submit]');
  await expect.poll(() => toast(page)).toMatch(/fecha/i);
  await page.fill('#f-ends', day(9));
  await page.click('#f button[type=submit]');
  await expect
    .poll(async () => (await stored(page)).places.find((p) => p.name === 'Taberna Nueva'))
    .toMatchObject({
      tags: ['vistas al mar', 'terraza'],
      price: 2,
      dishes: 'Pulpo y arroz',
      starts: day(2),
      ends: day(9),
    });
});

test('exports a place with dates to the calendar', async ({ page }) => {
  await page.click('[data-id=m1]');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#d-cal')]);
  const ics = await readFile(await download.path(), 'utf8');
  expect(download.suggestedFilename()).toMatch(/\.ics$/);
  expect(ics).toContain('SUMMARY:Mercadillo de Navidad');
  expect(ics).toContain('BEGIN:VALARM');
  expect(
    ics.split('\r\n').every((line) => Buffer.byteLength(line) <= 75),
    'lines folded at 75 bytes',
  ).toBe(true);
});

test('offers no calendar for something that has ended', async ({ page }) => {
  await page.click('[data-id=m2]');
  await expect(page.locator('#sheet .ev.big')).toContainText('terminó');
  await expect(page.locator('#d-cal')).toHaveCount(0);
});

test('exports a plan to the calendar', async ({ page }) => {
  await page.click('#plansBtn');
  await page.click('[data-plan=pl1]');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#pl-cal')]);
  const ics = await readFile(await download.path(), 'utf8');
  expect(ics).toContain('SUMMARY:🗓️ Sábado');
  expect(ics).toContain('LOCATION:Asador Paco\\, Murcia');
  expect(ics).toContain(`DTSTART;VALUE=DATE:${day(5).replaceAll('-', '')}`);
});
