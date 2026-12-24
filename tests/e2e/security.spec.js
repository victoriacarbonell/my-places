// Hostile text cannot run code, links cannot run scripts, and the strict CSP lets the app work.
// (Every test also fails on a CSP violation: see tests/support/fixtures.js.)
import { test, expect, seed, closeSheet } from '../support/fixtures.js';

const X = '"><img src=x onerror="window.__x=1"><svg onload="window.__x=2"><script>window.__x=3</script>';
const now = Date.now();
const HOSTILE = {
  cats: [{ id: 'c1', name: X, emoji: '<b>', color: 'red;background:url(https://evil.example/x)' }],
  places: [
    {
      id: 'p1',
      name: X,
      cat: 'c1',
      address: X,
      city: X,
      country: X,
      notes: X,
      dishes: X,
      who: X,
      web: 'javascript:window.__x=4',
      source: 'javascript:window.__x=5',
      tags: [X],
      price: 2,
      status: 'been',
      rating: 5,
      lat: 40.4,
      lng: -3.7,
      created: now,
      updated: now,
    },
  ],
};

test('text from an import or a shared list is shown, never run', async ({ page }) => {
  await seed(page, HOSTILE);
  await page.goto('/');
  await page.click('.seg [data-view=list]');
  await page.locator('.card').first().click();
  await expect(page.locator('#sheet h2')).toHaveText(X);
  for (const href of await page.locator('#sheet a[target]').evaluateAll((a) => a.map((x) => x.href))) {
    expect(href).not.toMatch(/^javascript:/i);
  }
  await closeSheet(page);
  await page.click('#catBtn');
  await expect(page.locator('#sheet')).toContainText(X);
  await closeSheet(page);
  for (const panel of ['#s-stats', '#s-world']) {
    await page.click('#setBtn');
    await page.click(panel);
    await expect(page.locator('#sheet h2')).toBeVisible();
    await closeSheet(page);
  }
  expect(await page.evaluate(() => window.__x)).toBeUndefined();
  expect(await page.locator('img[src="x"], svg[onload], #sheet script').count()).toBe(0);
  // A colour that is not a plain hex colour never reaches a style attribute.
  expect(await page.locator('[style*="evil.example"]').count()).toBe(0);
});

test('the map, the fonts and the emoji picker work under the CSP', async ({ page }) => {
  await seed(page, { places: [] });
  await page.goto('/');
  await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
  expect(await page.evaluate(() => document.fonts.check('600 16px Inter'))).toBe(true);
  await page.click('#catBtn');
  await page.locator('#sheet button', { hasText: 'Nuevo tipo' }).click();
  await page.click('#c-emo');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.querySelector('emoji-picker')?.shadowRoot?.querySelectorAll('button.emoji').length ?? 0,
      ),
    )
    .toBeGreaterThan(50);
});

test('the server sends the security headers', async ({ request }) => {
  const res = await request.get('/');
  const h = res.headers();
  expect(h['content-security-policy']).toContain("default-src 'self'");
  expect(h['content-security-policy']).toContain("object-src 'none'");
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['x-frame-options']).toBe('DENY');
  expect(h['cross-origin-opener-policy']).toBe('same-origin');
});
