// Deciding where to go: the random picker, the travel map and the home-screen shortcuts.
import { test, expect, seed, stored, UI_KEY, CATS } from '../support/fixtures.js';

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
    country: 'España',
    hours: 'Mo-Su off',
    created: 3,
  },
  {
    id: 'x1',
    name: 'Louvre',
    cat: 'otro',
    status: 'been',
    rating: 4,
    lat: 48.861,
    lng: 2.336,
    city: 'París',
    country: 'Francia',
    created: 2,
  },
  {
    id: 'x3',
    name: 'Tokyo Tower',
    cat: 'otro',
    status: 'want',
    lat: 35.66,
    lng: 139.75,
    city: 'Tokio',
    country: 'Japón',
    created: 0,
  },
];

test.use({ geolocation: { latitude: 37.99, longitude: -1.13 }, permissions: ['geolocation'] });

test.beforeEach(async ({ page }) => {
  await seed(page, { cats: CATS, places: PLACES });
});

test.describe('“Where shall we go today?”', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.click('#pickBtn');
  });

  test('counts the places that fit as the options change', async ({ page }) => {
    const go = page.locator('#pk-go');
    // To visit and open now: Asador Paco (24/7) and Tokyo Tower (no hours, so it counts).
    await expect(go).toHaveText('🎲 Elegir entre 2 sitios');
    await page.click('#pk-what [data-v=fav]'); // Café Luna and the Louvre
    await expect(go).toHaveText('🎲 Elegir entre 2 sitios');
    await page.click('#pk-what [data-v=want]');
    await page.uncheck('#pk-open'); // Café Cerrado too
    await expect(go).toHaveText('🎲 Elegir entre 3 sitios');
    await page.check('#pk-open');
    await page.click('#pk-price [data-v="1"]'); // Tokyo Tower has no price, so it counts
    await expect(go).toHaveText('🎲 Elegir entre 1 sitio');
    await page.click('#pk-tags [data-t="admite perros"]');
    await expect(go).toBeDisabled();
  });

  test('picks a place, another one, and goes back to the options', async ({ page }) => {
    await page.uncheck('#pk-open');
    await page.click('#pk-go');
    const first = await page.textContent('#sheet h2');
    expect(['Asador Paco', 'Café Cerrado', 'Tokyo Tower']).toContain(first);
    await page.click('#pk-again');
    await expect(page.locator('#sheet h2')).not.toHaveText(first);
    await page.click('#pk-back');
    await expect(page.locator('#pk-go')).toBeVisible();
  });
});

test('the travel map counts countries and cities, and filters by a country', async ({ page }) => {
  await page.goto('/');
  await page.click('#setBtn');
  await page.click('#s-world');
  await expect(page.locator('#wmap path').first()).toBeVisible();
  await expect(page.locator('#sheet .kpi').first()).toContainText('2'); // España and Francia
  await expect(page.locator('#sheet .wl button')).toHaveCount(2);
  await expect(page.locator('#sheet .chips .chip')).toContainText(['Japón']); // still to discover
  await page.click('#sheet .wl [data-cc=FR]');
  await expect.poll(async () => (await stored(page, UI_KEY)).zone).toMatch(/FR|Francia/);
  await expect(page.locator('#cards .card b')).toHaveText(['Louvre']);
});

for (const [action, title] of [
  ['pick', '¿Dónde vamos hoy?'],
  ['add', 'Nuevo sitio'],
  ['near', /cerca/i],
]) {
  test(`the home-screen shortcut “${action}” opens its panel and cleans the address`, async ({ page }) => {
    await page.goto(`/?a=${action}`);
    await expect(page.locator('#sheet h2')).toHaveText(title);
    expect(new URL(page.url()).search).toBe('');
  });
}
