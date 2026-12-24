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
  'js/captcha.js',
  'js/app.js',
  'js/config.js',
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
