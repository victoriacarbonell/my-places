/*!
 * Mis sitios — build for static hosting (Vercel or any other host).
 * Copyright (c) 2026 Victoria Carbonell Sánchez.
 * Licensed under the PolyForm Strict License 1.0.0. See LICENSE.
 *
 * The app itself needs no build. This script only:
 *  1. copies the files the app serves into dist/,
 *  2. writes dist/js/config.js from the environment variables SUPABASE_URL and SUPABASE_ANON_KEY
 *     (the names of Vercel's Supabase integration, NEXT_PUBLIC_SUPABASE_URL and
 *     NEXT_PUBLIC_SUPABASE_ANON_KEY, also work; with neither, the app runs in local-only mode),
 *  3. stamps the service worker with the commit, so every deploy replaces the cached app.
 * It refuses to build with a secret key: only the public (anon / publishable) key may ship.
 *
 * Run it with: node scripts/build.mjs
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.env.BUILD_OUT ? resolve(process.env.BUILD_OUT) : join(root, 'dist');
const env = process.env;
const FILES = ['index.html', 'manifest.webmanifest', 'sw.js', 'LICENSE', 'css', 'js', 'assets', 'vendor'];

const url = (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const key = (
  env.SUPABASE_ANON_KEY ||
  env.SUPABASE_PUBLISHABLE_KEY ||
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  ''
).trim();
// Cloudflare Turnstile site key (public), from js/config.js: turns on the "not a robot" check for
// username sign-up and sign-in. TURNSTILE_SITE_KEY, if set, replaces it.
const repoCaptcha =
  (readFileSync(join(root, 'js/config.js'), 'utf8').match(/captcha:\s*'([^']*)'/) || [])[1] || '';
const captcha = (env.TURNSTILE_SITE_KEY || repoCaptcha).trim();
const fail = (msg) => {
  console.error('\n✖ ' + msg + '\n');
  process.exit(1);
};

if (!!url !== !!key) fail('Set both SUPABASE_URL and SUPABASE_ANON_KEY, or neither (local-only mode).');
if (url && !/^https:\/\/[a-z0-9.-]+$/i.test(url))
  fail('SUPABASE_URL must look like https://<project>.supabase.co');
if (key) {
  // New-style keys: sb_publishable_… is public, sb_secret_… is not.
  if (/^sb_secret_/.test(key))
    fail(
      'That is a SECRET key. Use the publishable (anon) key: the secret one would give anyone full access to the database.',
    );
  // Legacy keys are JWTs: the payload says which role they grant.
  const parts = key.split('.');
  if (parts.length === 3) {
    let role = '';
    try {
      role = JSON.parse(Buffer.from(parts[1], 'base64url').toString()).role;
    } catch {
      /* not a JWT */
    }
    if (role && role !== 'anon')
      fail(
        `That key has the role "${role}". Use the anon (public) key: the service_role key would give anyone full access to the database.`,
      );
  } else if (!/^sb_publishable_/.test(key))
    fail('SUPABASE_ANON_KEY does not look like a Supabase anon or publishable key.');
}

if (captcha && !/^[\w-]{10,100}$/.test(captcha))
  fail('The Turnstile site key (captcha in js/config.js) does not look like one (e.g. 0x4AAAAAAA…).');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of FILES) cpSync(join(root, f), join(out, f), { recursive: true });

writeFileSync(
  join(out, 'js/config.js'),
  `/*!
 * Mis sitios — cloud configuration, written by scripts/build.mjs from the environment.
 * The URL and the publishable (anon) key are public by design: access to data is enforced by
 * Row Level Security (see supabase/schema.sql). The Turnstile site key is public too: Supabase
 * checks each CAPTCHA token with the secret key, which is only in the Supabase dashboard.
 */
window.MIS_SITIOS_CONFIG = ${JSON.stringify({ supabaseUrl: url, supabaseKey: key, ...(captcha && url ? { captcha } : {}) }, null, 2)};
`,
);

const version = (env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) || Date.now().toString(36);
const sw = readFileSync(join(out, 'sw.js'), 'utf8');
if (!/const V = '[^']*';/.test(sw)) fail('sw.js: version line not found');
writeFileSync(
  join(out, 'sw.js'),
  sw.replace(/const V = '([^']*)';/, (_, v) => `const V = '${v}-${version}';`),
);

console.log(
  `✔ Built dist/ (${url ? 'cloud sync on: ' + url : 'local-only mode: no Supabase variables'}${captcha && url ? '; CAPTCHA on' : ''}; service worker ${version})`,
);
