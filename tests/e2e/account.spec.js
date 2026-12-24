// Accounts with a username and password, with the "not a robot" check. Needs the test cloud.
import { test, expect, seed, toast } from '../support/fixtures.js';
import { useCloud, POSTGREST } from '../support/cloud.js';

test.skip(!POSTGREST, 'needs PostgREST: set POSTGREST_URL (see README, Testing)');

const submit = (page) => page.click('#lg-go');
const unique = () => 'carla' + Date.now().toString(36);

test.beforeEach(async ({ page }) => {
  await seed(page, { places: [] });
});

test('creates an account, refusing easy passwords, and signs in on another device', async ({
  page,
  context,
  browser,
}) => {
  const accounts = new Map();
  const { calls } = await useCloud(context, { accounts });
  await page.goto('/');
  await page.click('#setBtn');
  await page.click('[data-lg=up]');
  const user = unique();
  await page.fill('#lg-user', user);
  await page.fill('#lg-name', 'Carla');
  await page.check('#lg-ack');
  for (const [password, why] of [
    ['corta123', 'al menos 10 caracteres'],
    ['1234567890', 'de las primeras que prueba'],
    ['aaaaaaaaaaaa', 'el mismo carácter repetido'],
    [`${user}2026`, 'llevar dentro tu usuario'],
  ]) {
    await page.fill('#lg-pass', password);
    await submit(page);
    await expect.poll(() => toast(page)).toContain(why);
  }
  expect(calls).toEqual([]); // nothing was sent for the weak ones

  await page.fill('#lg-pass', 'paseo-del-rio-azul');
  await submit(page);
  await expect.poll(() => toast(page)).toBe('Cuenta creada');
  expect(calls[0].path).toBe('/auth/v1/signup');
  expect(calls[0].body.gotrue_meta_security.captcha_token).toMatch(/^token-/);

  const other = await browser.newContext({ locale: 'es-ES', viewport: { width: 420, height: 860 } });
  await useCloud(other, { accounts });
  const phone = await other.newPage();
  await seed(phone, { places: [] });
  await phone.goto('/');
  await phone.click('#setBtn');
  await phone.fill('#lg-user', user);
  await phone.fill('#lg-pass', 'otra-contraseña-mal');
  await submit(phone);
  await expect.poll(() => toast(phone)).toBe('Usuario o contraseña incorrectos.');
  await phone.fill('#lg-pass', 'paseo-del-rio-azul');
  await submit(phone);
  await expect.poll(() => toast(phone)).toBe('Sesión iniciada');
  await expect(phone.locator('.acct')).toContainText(user);
  await other.close();
});

test('a username can only be taken once', async ({ page, context }) => {
  const accounts = new Map();
  await useCloud(context, { accounts });
  const user = unique();
  accounts.set(`${user}@usuarios.mis-sitios.example`, { password: 'x' });
  await page.goto('/');
  await page.click('#setBtn');
  await page.click('[data-lg=up]');
  await page.fill('#lg-user', user);
  await page.fill('#lg-pass', 'paseo-del-rio-azul');
  await page.check('#lg-ack');
  await submit(page);
  await expect.poll(() => toast(page)).toContain('Ese usuario ya existe');
});

test('waits for the check by itself when the button is pressed too soon', async ({ page, context }) => {
  await useCloud(context);
  await page.addInitScript(() => (window.__tsHold = true));
  await page.goto('/');
  await page.click('#setBtn');
  await expect(page.locator('#lg-cap')).toHaveAttribute('data-appearance', 'interaction-only'); // invisible unless unsure
  await page.fill('#lg-user', unique());
  await page.fill('#lg-pass', 'paseo-del-rio-azul');
  await submit(page);
  await expect(page.locator('#lg-go')).toHaveText('Un momento…');
  await expect(page.locator('#lg-go')).toBeDisabled();
  await page.evaluate(() => window.__tsPass());
  await expect.poll(() => toast(page)).toBe('Usuario o contraseña incorrectos.'); // it went on alone
});
