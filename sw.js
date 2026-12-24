/*!
 * Mis sitios — service worker: lets the app open without a connection.
 * Copyright (c) 2026 Victoria Carbonell Sánchez.
 * Licensed under the PolyForm Strict License 1.0.0. See LICENSE.
 *
 * - Opening the app and its code (HTML, CSS, JS, config, manifest): network first, so a deploy
 *   is picked up on the first visit and the page never runs with code from the previous
 *   version; the cache is the fallback when offline or when the network takes over 4 s.
 *   The libraries are part of the app (vendor/), so they follow the same rule.
 * - Images, fonts and data files (world map, emoji names): served from the cache at once and
 *   refreshed in the background (stale-while-revalidate): they rarely change.
 * - Map tiles: kept in their own cache, capped, so areas you have seen still show offline.
 * - Data services (Supabase, Nominatim, Photon) always go to the network: they are never cached.
 */
const V = 'v2';
const APP = 'app-' + V,
  TILES = 'tiles-' + V,
  MAX_TILES = 800;
const SHELL = [
  './',
  'index.html',
  'css/styles.css',
  'js/theme.js',
  'js/config.js',
  'js/main.js',
  'js/cloud/accounts.js',
  'js/cloud/auth.js',
  'js/cloud/captcha.js',
  'js/cloud/client.js',
  'js/cloud/login.js',
  'js/cloud/rows.js',
  'js/cloud/shared.js',
  'js/cloud/sync.js',
  'js/core/changes.js',
  'js/core/clean.js',
  'js/core/countries.js',
  'js/core/defaults.js',
  'js/core/dom.js',
  'js/core/filters.js',
  'js/core/hours.js',
  'js/core/i18n.js',
  'js/core/lists.js',
  'js/core/migrate.js',
  'js/core/photos.js',
  'js/core/pick.js',
  'js/core/places.js',
  'js/core/plans.js',
  'js/core/position.js',
  'js/core/storage.js',
  'js/core/store.js',
  'js/core/text.js',
  'js/io/backup.js',
  'js/io/csv.js',
  'js/io/geo.js',
  'js/io/links.js',
  'js/io/share-code.js',
  'js/io/takeout.js',
  'js/io/zip.js',
  'js/ui/calendar.js',
  'js/ui/categories.js',
  'js/ui/detail.js',
  'js/ui/draft.js',
  'js/ui/emoji.js',
  'js/ui/english.js',
  'js/ui/form-photos.js',
  'js/ui/form-tags.js',
  'js/ui/form.js',
  'js/ui/google-import.js',
  'js/ui/html.js',
  'js/ui/incoming.js',
  'js/ui/join.js',
  'js/ui/location.js',
  'js/ui/map.js',
  'js/ui/nearby.js',
  'js/ui/paste.js',
  'js/ui/pick.js',
  'js/ui/place-search.js',
  'js/ui/plans.js',
  'js/ui/settings.js',
  'js/ui/share-in.js',
  'js/ui/share-out.js',
  'js/ui/shared-add.js',
  'js/ui/shared-home.js',
  'js/ui/shared-list.js',
  'js/ui/shared-place.js',
  'js/ui/sheet.js',
  'js/ui/stats.js',
  'js/ui/types.js',
  'js/ui/views.js',
  'js/ui/world.js',
  'manifest.webmanifest',
  'vendor/leaflet/leaflet.css',
  'vendor/leaflet/leaflet.js',
  'vendor/maplibre/maplibre-gl.css',
  'vendor/maplibre/maplibre-gl.js',
  'vendor/maplibre/leaflet-maplibre-gl.js',
  'vendor/supabase/supabase.js',
  'vendor/fonts/fonts.css',
  'assets/icon-32.png?v=2',
  'assets/icon-180.png?v=2',
  'assets/icon-192.png?v=2',
  'assets/icon-512.png?v=2',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(APP)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => ![APP, TILES].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cache, max) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}
async function swr(req, name, max) {
  const cache = await caches.open(name),
    hit = await cache.match(req);
  const net = fetch(req)
    .then((res) => {
      if (res && (res.ok || res.type === 'opaque'))
        cache.put(req, res.clone()).then(() => max && trim(cache, max));
      return res;
    })
    .catch(() => hit);
  return hit || net;
}

// Network first, with the cached copy when offline or slow. The network answer still refreshes
// the cache when it arrives late.
async function netFirst(req, key) {
  const cache = await caches.open(APP);
  const net = fetch(req).then((res) => {
    if (res && res.ok) cache.put(key || req, res.clone());
    return res;
  });
  net.catch(() => {}); // a late failure after the cached copy was used is not an error
  const slow = new Promise((ok) => setTimeout(ok, 4000)).then(() => cache.match(key || req));
  try {
    return await Promise.race([net, slow.then((hit) => hit || net)]);
  } catch {
    return (await cache.match(key || req)) || Response.error();
  }
}
const CODE = /\.(html|css|js|webmanifest)$|\/$/;

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate') {
    // ?share_text=… (Android share) and #s=… (shared links) still open the cached page.
    e.respondWith(netFirst(req, 'index.html'));
    return;
  }
  if (url.origin === location.origin) {
    e.respondWith(CODE.test(url.pathname) ? netFirst(req) : swr(req, APP));
    return;
  }
  if (url.hostname === 'tiles.openfreemap.org') {
    e.respondWith(swr(req, TILES, MAX_TILES));
    return;
  }
  // Everything else (Supabase, Nominatim, Photon, OSM tiles…) goes straight to the network.
});
