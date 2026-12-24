/*!
 * Mis sitios — copies the third-party libraries and fonts into vendor/, so the app loads no code
 * from other servers (a compromised CDN could otherwise run its code inside the app).
 * Copyright (c) 2026 Victoria Carbonell Sánchez.
 * Licensed under the PolyForm Strict License 1.0.0. See LICENSE.
 *
 * Run it only to add or update a library: `node scripts/vendor.mjs`. vendor/ is committed, so
 * deploys do not depend on npm. Each package is downloaded from the npm registry and checked
 * against the hash pinned below before anything is written: a changed package stops the script.
 * To update one, change its version, set its hash to '' and run the script: it prints the
 * registry's hash, which you check and pin.
 * Needs Node 18+ and `tar` (macOS, Linux and Windows 10+ have it).
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  readFileSync,
  copyFileSync,
  readdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'vendor');

const PINNED = {
  'leaflet@1.9.4':
    'sha512-nxS1ynzJOmOlHp+iL3FyWqK89GtNL8U8rvlMOsQdTTssxZwCXh8N2NB3GDQOL+YR3XnWyZAxwQixURb+FA74PA==',
  'maplibre-gl@5.24.0':
    'sha512-ALyFxgtd5R+65UqZ/++lOqwWcC0SNho9c27fYSyLmG7AfnAul2o46F05aDJGPbFU57wos9dgcIySHs0Xe6ia3A==',
  '@maplibre/maplibre-gl-leaflet@0.1.4':
    'sha512-k57wcndZIvq3m08g2je4pjUPGr43ffNW3j+gXbymt8Vi2l1lUERUi1UmdTZcTPN8LuDDYOMWRNBaSLwpAu02ew==',
  '@supabase/supabase-js@2.119.2':
    'sha512-4HvF4G2DwdqjmwPBpz9RHnXWfdK0wSkw4yBhxe64CdeF8gdxsTF9WZuHFuNWtQnHllq71ZDyAghr4Q8nC0m/NA==',
  'emoji-picker-element@1.29.1':
    'sha512-TOiHzu9Dqib3x4MwcAi3wi3RdyT4SoeB4b15AvH1ks4SBwTl7DeebhZ0d3x6dNi4XfNU7IGRZ7NBQllj0RqwrQ==',
  'emoji-picker-element-data@1.8.0':
    'sha512-VfRuRJNEDLS1JKlNS4olaqhjX5S1nnZ+ZHG73b/dV8QeZyi0yPruTPEE72EmF6XO3k/9hj3lybMIYMOYXb/57A==',
  '@fontsource/inter@5.3.2':
    'sha512-I+pXQo1WKffhFiryhbijhnUhoTYAy5WXaAXrRWe7VzMFEKUyQEnSrbNB3IogsYpw1rD0RUNm5SzrV5CCuBMQ7w==',
  '@fontsource/outfit@5.3.1':
    'sha512-lawNhYEgHNDe6Bm99TPkCOa/rzVN19NAbU5NlM4wo04xpNBI1tguR2kdlRR0v8AldQbgBPyZN5Z9DequdfbVxA==',
};

// package -> [file in the package, path under vendor/]
const FILES = {
  'leaflet@1.9.4': [
    ['dist/leaflet.js', 'leaflet/leaflet.js'],
    ['dist/leaflet.css', 'leaflet/leaflet.css'],
    ['LICENSE', 'leaflet/LICENSE'],
    ...['layers.png', 'layers-2x.png', 'marker-icon.png', 'marker-icon-2x.png', 'marker-shadow.png'].map(
      (f) => [`dist/images/${f}`, `leaflet/images/${f}`],
    ),
  ],
  'maplibre-gl@5.24.0': [
    ['dist/maplibre-gl.js', 'maplibre/maplibre-gl.js'],
    ['dist/maplibre-gl.css', 'maplibre/maplibre-gl.css'],
    ['LICENSE.txt', 'maplibre/LICENSE.txt'],
  ],
  '@maplibre/maplibre-gl-leaflet@0.1.4': [
    ['leaflet-maplibre-gl.js', 'maplibre/leaflet-maplibre-gl.js'],
    ['LICENSE', 'maplibre/LICENSE-leaflet-maplibre-gl'],
  ],
  '@supabase/supabase-js@2.119.2': [
    ['dist/umd/supabase.js', 'supabase/supabase.js'],
    ['LICENSE', 'supabase/LICENSE'],
  ],
  // Its shadow DOM stylesheet is allowed by its SHA-256 in vercel.json (style-src-elem): a new
  // version needs the new hash there (the CSP test in tests/e2e/security.spec.js fails until then).
  'emoji-picker-element@1.29.1': [
    ['picker.js', 'emoji-picker/picker.js'],
    ['database.js', 'emoji-picker/database.js'],
    ['i18n/es.js', 'emoji-picker/i18n/es.js'],
    ['i18n/en.js', 'emoji-picker/i18n/en.js'],
    ['LICENSE', 'emoji-picker/LICENSE'],
  ],
  'emoji-picker-element-data@1.8.0': [
    ['es/cldr/data.json', 'emoji-picker/data/es.json'],
    ['en/cldr/data.json', 'emoji-picker/data/en.json'],
    ['LICENSE', 'emoji-picker/LICENSE-data'],
  ],
  '@fontsource/inter@5.3.2': [['LICENSE', 'fonts/LICENSE-inter']],
  '@fontsource/outfit@5.3.1': [['LICENSE', 'fonts/LICENSE-outfit']],
};
// Fonts: only the weights the app uses, Latin and Latin Extended (Spanish, Catalan, Portuguese…).
const FONTS = {
  Inter: ['@fontsource/inter@5.3.2', 'inter', [400, 500, 600]],
  Outfit: ['@fontsource/outfit@5.3.1', 'outfit', [600, 800]],
};
const RANGES = {
  latin:
    'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  'latin-ext':
    'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
};

async function fetchPackage(spec, dir) {
  const at = spec.lastIndexOf('@'),
    name = spec.slice(0, at),
    version = spec.slice(at + 1);
  const meta = await (await fetch(`https://registry.npmjs.org/${name}/${version}`)).json();
  if (!PINNED[spec]) {
    console.log(`${spec}: registry hash ${meta.dist.integrity} (check it and pin it)`);
    process.exit(1);
  }
  const tgz = Buffer.from(await (await fetch(meta.dist.tarball)).arrayBuffer());
  const got = 'sha512-' + createHash('sha512').update(tgz).digest('base64');
  if (got !== PINNED[spec]) throw new Error(`${spec}: the download does not match the pinned hash`);
  const into = join(dir, spec.replace(/[@/]/g, '_'));
  mkdirSync(into, { recursive: true });
  writeFileSync(join(into, 'p.tgz'), tgz);
  execFileSync('tar', ['-xzf', 'p.tgz'], { cwd: into });
  return join(into, 'package');
}

const work = mkdtempSync(join(tmpdir(), 'vendor-'));
try {
  rmSync(OUT, { recursive: true, force: true });
  const pkgs = {};
  for (const spec of Object.keys(PINNED)) pkgs[spec] = await fetchPackage(spec, work);
  for (const [spec, list] of Object.entries(FILES))
    for (const [from, to] of list) {
      mkdirSync(dirname(join(OUT, to)), { recursive: true });
      copyFileSync(join(pkgs[spec], from), join(OUT, to));
    }
  let css =
    '/* Inter and Outfit (SIL Open Font License 1.1), from Fontsource. Written by scripts/vendor.mjs. */\n';
  for (const [family, [spec, slug, weights]] of Object.entries(FONTS))
    for (const w of weights)
      for (const [sub, range] of Object.entries(RANGES)) {
        const file = `${slug}-${sub}-${w}-normal.woff2`;
        copyFileSync(join(pkgs[spec], 'files', file), join(OUT, 'fonts', file));
        css += `@font-face{font-family:'${family}';font-style:normal;font-display:swap;font-weight:${w};src:url(${file}) format('woff2');unicode-range:${range}}\n`;
      }
  writeFileSync(join(OUT, 'fonts', 'fonts.css'), css);
  // Drop the source map references: the maps are not copied.
  for (const f of [
    'leaflet/leaflet.js',
    'maplibre/maplibre-gl.js',
    'supabase/supabase.js',
    'emoji-picker/picker.js',
    'emoji-picker/database.js',
  ]) {
    const p = join(OUT, f);
    writeFileSync(p, readFileSync(p, 'utf8').replace(/\n\/\/# sourceMappingURL=\S+\s*$/, '\n'));
  }
  const count = (d) =>
    readdirSync(d, { withFileTypes: true }).reduce(
      (n, e) => n + (e.isDirectory() ? count(join(d, e.name)) : 1),
      0,
    );
  console.log(`vendor/: ${count(OUT)} files from ${Object.keys(PINNED).length} packages, all hashes checked`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
