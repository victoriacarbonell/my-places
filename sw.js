/*!
 * Mis sitios — service worker: lets the app open without a connection.
 * Copyright (c) 2026 Victoria Carbonell Sánchez.
 * Licensed under the PolyForm Strict License 1.0.0. See LICENSE.
 *
 * - App files and libraries: served from the cache at once and refreshed in the background
 *   (stale-while-revalidate), so a new version shows up on the next visit.
 * - Opening the app: network first, so a deploy is picked up right away; the cached page
 *   is the fallback when offline.
 * - Map tiles: kept in their own cache, capped, so areas you have seen still show offline.
 * - Data services (Supabase, Nominatim, Photon) always go to the network: they are never cached.
 */
const V = 'v2';
const APP = 'app-' + V, LIBS = 'libs-' + V, TILES = 'tiles-' + V, MAX_TILES = 800;
const SHELL = ['./', 'index.html', 'css/styles.css', 'js/app.js', 'js/config.js', 'manifest.webmanifest', 'assets/icon-32.png', 'assets/icon-180.png', 'assets/icon-192.png', 'assets/icon-512.png'];
const LIB_HOSTS = ['cdnjs.cloudflare.com', 'unpkg.com', 'cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => ![APP, LIBS, TILES].includes(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function trim(cache, max) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}
async function swr(req, name, max) {
  const cache = await caches.open(name), hit = await cache.match(req);
  const net = fetch(req).then(res => {
    if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).then(() => max && trim(cache, max));
    return res;
  }).catch(() => hit);
  return hit || net;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate') {
    // ?share_text=… (Android share) and #s=… (shared links) still open the cached page.
    e.respondWith(fetch(req).then(res => {
      caches.open(APP).then(c => c.put('index.html', res.clone()));
      return res;
    }).catch(() => caches.match('index.html')));
    return;
  }
  if (url.origin === location.origin) { e.respondWith(swr(req, APP)); return; }
  if (LIB_HOSTS.includes(url.hostname)) { e.respondWith(swr(req, LIBS)); return; }
  if (url.hostname === 'tiles.openfreemap.org') { e.respondWith(swr(req, TILES, MAX_TILES)); return; }
  // Everything else (Supabase, Nominatim, Photon, OSM tiles…) goes straight to the network.
});
