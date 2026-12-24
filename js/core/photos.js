/*
 * Photos. They live in IndexedDB (store 'photos', key = photo key, value = JPEG data URL),
 * because localStorage is too small for images, and in memory in PH once loaded.
 */

/** Photo key → JPEG data URL, for the photos on this device. */
import { toast } from './dom.js';
import { T } from './i18n.js';
import { D } from './store.js';

export const PH = new Map();
export const MAX_PICS = 20;

let opening = null;
const openDB = () =>
  (opening ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('mis-sitios', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));

/** Runs `work(store)` in a transaction; resolves with its request's result when it is done. */
async function inStore(mode, work) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction('photos', mode),
      request = work(t.objectStore('photos'));
    t.oncomplete = () => resolve(request?.result);
    t.onerror = () => reject(t.error);
  });
}

/** Saves a photo (or deletes it, with no url) here and in memory. */
export async function setPhoto(key, url) {
  try {
    if (url) {
      PH.set(key, url);
      await inStore('readwrite', (s) => s.put(url, key));
    } else {
      PH.delete(key);
      await inStore('readwrite', (s) => s.delete(key));
    }
  } catch {
    toast(T('No se ha podido guardar la foto', 'Could not save the photo'));
  }
}

/** Deletes every photo on this device. */
export async function clearPhotos() {
  PH.clear();
  await inStore('readwrite', (s) => s.clear()).catch(() => {
    // The database could not be opened, so it holds nothing to delete.
  });
}

// Resolves once the photos on this device are loaded; sync waits for it so it does not download them again.
export let phReady = Promise.resolve();

/** Loads this device's photos into memory. Resolves with whether there are any. */
export function loadPhotos() {
  phReady = (async () => {
    const keys = await inStore('readonly', (s) => s.getAllKeys()),
      urls = await inStore('readonly', (s) => s.getAll());
    keys.forEach((k, i) => PH.set(k, urls[i]));
  })();
  return phReady.then(
    () => PH.size > 0,
    () => false, // no IndexedDB (some private modes): the app works without photos
  );
}

/** A photo saved here before cloud sync existed is listed on its place too. Returns whether any was. */
export function adoptOldPhotos() {
  let changed = false;
  for (const p of D.places)
    if (PH.has(p.id) && !p.photos.includes(p.id)) {
      p.photos.unshift(p.id);
      changed = true;
    }
  return changed;
}

/** Resizes to 1000 px at most and re-encodes as JPEG, so each photo stays around 100 KB. */
export async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const k = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight)),
      canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * k);
    canvas.height = Math.round(img.naturalHeight * k);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.75);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Photo keys of a place that are on this device, cover first. */
export const pics = (p) => (p.photos || []).filter((k) => PH.has(k));
/** The place's cover photo, or null. */
export const coverURL = (p) => PH.get(pics(p)[0]) ?? null;

/** Drops photos no place refers to any more (after a delete here or on another device). */
export function gcPhotos() {
  const live = new Set(D.places.flatMap((p) => p.photos || []));
  for (const k of [...PH.keys()]) if (!live.has(k)) setPhoto(k, null);
}
