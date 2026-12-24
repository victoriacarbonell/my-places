// What a deploy produces: the build, the service worker's updates and the offline app.
import { execFileSync } from 'node:child_process';
import { appendFile, cp, readdir, readFile, rm } from 'node:fs/promises';
import { sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, seed } from '../support/fixtures.js';
import { serve } from '../support/serve.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SITE = ['index.html', 'manifest.webmanifest', 'sw.js', 'vercel.json', 'css', 'js', 'assets', 'vendor'];

function build(out, env = {}) {
  return execFileSync(process.execPath, ['scripts/build.mjs'], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, BUILD_OUT: out, ...env },
  });
}

test('the build writes the public configuration and stamps the service worker', async ({ page }, info) => {
  const out = info.outputPath('dist');
  const log = build(out, {
    SUPABASE_URL: 'https://demo.supabase.co/',
    SUPABASE_ANON_KEY: 'sb_publishable_demo123',
  });
  expect(log).toContain('cloud sync on');
  const config = await readFile(`${out}/js/config.js`, 'utf8');
  expect(config).toContain('"supabaseUrl": "https://demo.supabase.co"');
  expect(config).toContain('"supabaseKey": "sb_publishable_demo123"');
  expect(config).toContain('"captcha"');
  expect(await readFile(`${out}/sw.js`, 'utf8')).not.toContain("const V = 'v2'");

  await cp(`${ROOT}/vercel.json`, `${out}/vercel.json`);
  const site = await serve(out);
  await seed(page, { places: [] });
  await page.goto(site.url);
  await expect(page.locator('#setBtn')).toBeVisible();
  expect(await page.evaluate(() => window.MIS_SITIOS_CONFIG.supabaseUrl)).toBe('https://demo.supabase.co');
  site.stop();
});

// Playwright wants the fixtures object even when a test uses none.
// eslint-disable-next-line no-empty-pattern
test('the build refuses a secret key', async ({}, info) => {
  const secret =
    'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from('{"role":"service_role"}').toString('base64url') + '.x';
  expect(() =>
    build(info.outputPath('dist'), { SUPABASE_URL: 'https://demo.supabase.co', SUPABASE_ANON_KEY: secret }),
  ).toThrow(/service_role/);
});

test('a deploy shows on the first visit, and the app opens offline', async ({ page, context }, info) => {
  const dir = info.outputPath('site');
  for (const f of SITE) await cp(`${ROOT}/${f}`, `${dir}/${f}`, { recursive: true });
  const site = await serve(dir);
  await seed(page, { places: [] });
  await page.goto(site.url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await appendFile(`${dir}/js/main.js`, '\nwindow.DEPLOY_MARK = 2;\n');
  await appendFile(`${dir}/css/styles.css`, '\nbody { --deploy-mark: 2; }\n');
  await page.reload();
  expect(await page.evaluate(() => window.DEPLOY_MARK)).toBe(2);
  expect(
    await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--deploy-mark').trim()),
  ).toBe('2');

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#setBtn')).toBeVisible();
  expect(await page.evaluate(() => window.DEPLOY_MARK)).toBe(2);
  await page.goto(`${site.url}/?share_text=hola`);
  await expect(page.locator('#setBtn')).toBeVisible();
  await context.setOffline(false);
  site.stop();
  await rm(dir, { recursive: true });
});

// Offline, the app only opens if every file it loads is in the cache: a module missing from the
// list breaks the whole import graph. And a file listed but gone makes the install fail.
// eslint-disable-next-line no-empty-pattern
test('the service worker caches every script of the app', async ({}) => {
  const sw = await readFile(`${ROOT}/sw.js`, 'utf8');
  const shell = [...sw.match(/const SHELL = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const scripts = (await readdir(`${ROOT}/js`, { recursive: true }))
    .filter((f) => f.endsWith('.js'))
    .map((f) => `js/${f.split(sep).join('/')}`);
  expect(shell.filter((f) => f.startsWith('js/')).sort()).toEqual(scripts.sort());
  expect(new Set(shell).size).toBe(shell.length);
});
