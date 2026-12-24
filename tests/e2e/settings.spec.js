// Language and theme.
import { test, expect, seed, stored, UI_KEY, CATS } from '../support/fixtures.js';

test.beforeEach(async ({ page }) => {
  await seed(page, { cats: CATS, places: [] });
  await page.goto('/');
  await page.click('#setBtn');
});

test('switches the interface to English and back', async ({ page }) => {
  await page.click('#s-lang [data-lang=en]');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#statsBtn')).toHaveText('📊 Stats');
  await page.click('#setBtn');
  await expect(page.locator('#sheet h2').first()).toHaveText('Settings');
  await page.click('#s-lang [data-lang=es]');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
});

test('keeps the chosen theme, also before the page is drawn', async ({ page }) => {
  await page.click('#s-theme [data-th=dark]');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect((await stored(page, UI_KEY)).theme).toBe('dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
