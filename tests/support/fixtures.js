// Shared test setup: a page with the outside world blocked, the location prompt already
// answered, helpers to seed and read the app's data, and a check that nothing threw.
import { test as base, expect } from '@playwright/test';

export const DATA_KEY = 'mis-sitios-v1';
export const UI_KEY = 'mis-sitios-ui-v1';

// An empty map style, so MapLibre draws without the real tile server.
const MAP_STYLE = {
  version: 8,
  sources: {},
  layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#eee' } }],
};

export const CATS = [
  { id: 'rest', name: 'Restaurantes', color: '#ef4444', emoji: '🍽️' },
  { id: 'cafe', name: 'Cafeterías', color: '#a16207', emoji: '☕' },
  { id: 'otro', name: 'Otros', color: '#94a3b8', emoji: '📍' },
];

/** A date `days` from today, as YYYY-MM-DD. */
export function day(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}

/** Blocks every outside service; the map style gets an empty one. */
export async function blockOutside(context) {
  // The route added last is tried first: the map style is answered, everything else refused.
  await context.route(/openfreemap|openstreetmap|nominatim|photon|challenges\.cloudflare/, (r) => r.abort());
  await context.route(/tiles\.openfreemap\.org\/styles/, (r) =>
    r.fulfill({ json: MAP_STYLE, headers: { 'access-control-allow-origin': '*' } }),
  );
}

/** A page in a new, empty browser context (another person or device), with the outside blocked. */
export async function freshPage(browser) {
  const context = await browser.newContext({ locale: 'es-ES', viewport: { width: 420, height: 860 } });
  await blockOutside(context);
  return context.newPage();
}

/** Sets the app's data before the first load only (later reloads keep what the app saved). */
export async function seed(page, data, ui = {}) {
  await page.addInitScript(
    ([appData, uiData, dataKey, uiKey]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      const empty = { catsV: 3, cats: [], places: [], plans: [] };
      if (appData) localStorage.setItem(dataKey, JSON.stringify({ ...empty, ...appData }));
      localStorage.setItem(uiKey, JSON.stringify({ locAsk: Date.now(), ...uiData }));
    },
    [data, ui, DATA_KEY, UI_KEY],
  );
}

/** What the app has saved on the device ({ places: [] } before it has saved anything). */
export const stored = (page, key = DATA_KEY) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k)) ?? { places: [], cats: [], plans: [] }, key);

/** Text of the last toast. */
export const toast = async (page) => (await page.textContent('#toast')).trim();

/** Closes the open panel. */
export async function closeSheet(page) {
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet')).not.toHaveClass(/\bon\b/);
}

export const test = base.extend({
  context: async ({ context }, use) => {
    await blockOutside(context);
    await use(context);
  },
  // Fails the test if the page threw an error nobody caught, or broke the Content Security Policy.
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      window.__cspViolations = [];
      document.addEventListener('securitypolicyviolation', (e) =>
        window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`),
      );
    });
    await use(page);
    expect(errors, 'uncaught errors in the page').toEqual([]);
    if (!page.isClosed() && page.url().startsWith('http')) {
      const violations = await page.evaluate(() => window.__cspViolations || []).catch(() => []);
      expect(violations, 'Content Security Policy violations').toEqual([]);
    }
  },
});

export { expect };
