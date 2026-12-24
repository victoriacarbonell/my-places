// Plans: group places for a day, put them in order, see them on the map and share them.
import { test, expect, seed, stored, closeSheet, CATS } from '../support/fixtures.js';
import { receiveLink, copyLinksInstead } from '../support/share.js';

const PLACES = [
  { id: 'a', name: 'Lejos', cat: 'rest', status: 'want', lat: 38.02, lng: -1.13, created: 1 },
  { id: 'b', name: 'Cerca', cat: 'otro', status: 'want', lat: 37.991, lng: -1.13, created: 2 },
  { id: 'c', name: 'Medio', cat: 'rest', status: 'want', lat: 38.0, lng: -1.13, created: 3 },
];
const order = (page) => page.locator('.pitems .pit b');

test.use({
  geolocation: { latitude: 37.99, longitude: -1.13 },
  permissions: ['geolocation', 'clipboard-read', 'clipboard-write'],
});

async function makePlan(page) {
  await page.click('#plansBtn');
  await page.fill('#pl-new', 'Sábado en Murcia');
  await page.click('#pl-add');
  await expect(page.locator('#sheet .hint')).toBeVisible();
  for (const id of ['a', 'b', 'c']) {
    await closeSheet(page);
    await page.click('.seg [data-view=list]');
    await page.click(`[data-id=${id}]`);
    await page.click('#d-plan');
    await page.click('[data-pl]');
    await page.click('#pp-done');
  }
  await closeSheet(page);
  await page.click('#plansBtn');
  await page.click('[data-plan]');
}

test.beforeEach(async ({ page }) => {
  await seed(page, { cats: CATS, places: PLACES });
  await page.goto('/');
});

test('builds a plan, orders it from where I am and moves a stop', async ({ page }) => {
  await makePlan(page);
  await expect(order(page)).toHaveText(['Lejos', 'Cerca', 'Medio']);
  await page.click('#pl-sort');
  await expect(order(page)).toHaveText(['Cerca', 'Medio', 'Lejos']);
  await page.click('[data-down="0"]');
  await expect(order(page)).toHaveText(['Medio', 'Cerca', 'Lejos']);
  await expect(page.locator('.acts a.main')).toHaveAttribute('href', /google\.com\/maps\/dir\//);
});

test('shows the plan on the map, numbered, until it is closed', async ({ page }) => {
  await makePlan(page);
  await page.click('#pl-map');
  await expect(page.locator('.pin.num span')).toHaveText(['1', '2', '3']);
  await expect(page.locator('#planChip')).toContainText('Sábado en Murcia');
  await page.click('#planChip');
  await expect(page.locator('#planChip')).toBeHidden();
  await expect(page.locator('.pin')).toHaveCount(3);
});

test('shares a plan that the other person receives in the same order', async ({ page, browser }) => {
  await makePlan(page);
  await copyLinksInstead(page);
  await page.click('#pl-share');
  await page.fill('#sh-name', 'Vicky');
  await page.click('#sh-go');
  await expect(page.locator('#toast')).toContainText('Enlace copiado');
  const link = await page.evaluate(() => navigator.clipboard.readText());

  const other = await receiveLink(browser, link);
  await other.click('#si-add');
  await expect(other.locator('#pl-name')).toHaveValue('Sábado en Murcia');
  await expect(order(other)).toHaveText(['Lejos', 'Cerca', 'Medio']);
  await other.context().close();
});

test('deleting a place takes it out of its plans', async ({ page }) => {
  await makePlan(page);
  await closeSheet(page);
  await page.click('.seg [data-view=list]');
  await page.click('[data-id=b]');
  await page.click('[data-act=del]');
  await page.click('[data-act=del]');
  await expect.poll(async () => (await stored(page)).plans[0].items).toEqual(['a', 'c']);
});
