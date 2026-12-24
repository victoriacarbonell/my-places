/*
 * The app's state, saved on this device.
 *
 * D, the data (localStorage, KEY):
 *   places: [{id, name, cat, rating 0-5, status 'want'|'been',
 *             web, gmaps, source (reel/TikTok where it was found), notes, address, city, region, country,
 *             lat, lng, created,
 *             who (who recommended it), visited 'YYYY-MM-DD', again ''|'yes'|'no' (would go back),
 *             hours (opening hours in OpenStreetMap syntax, e.g. "Mo-Fr 09:00-14:00; Sa 10:00-14:00"),
 *             tags [free labels, e.g. "terraza"], price 0-4 (0 = not set, 1-4 = € to €€€€),
 *             dishes (what to order), starts/ends 'YYYY-MM-DD' or '' (places that are only on for some dates),
 *             photos [photo keys; the first is the cover. A photo saved before several were allowed
 *             has the place id as its key]}]
 *   Fields added later may be missing on older places: read them with defaults (tagsOf(p), p.price||0).
 *   cats:   [{id, name, color, emoji}]   emoji is shown on map pins, the category list and cards
 *   plans:  [{id, name, date 'YYYY-MM-DD' or '', items: [place ids in visiting order]}]
 *   catsV:  version of the category data already migrated
 *   sync:   cloud bookkeeping (see defaults.js and cloud/sync.js)
 * Photos live in IndexedDB (see photos.js), because localStorage is too small for images.
 *
 * U, the choices made on this device (view, filters, sort…), is saved apart, under UIKEY.
 */
import { stamp } from './changes.js';
import { emptyData, PALETTE, uiDefaults } from './defaults.js';
import { toast } from './dom.js';
import { T } from './i18n.js';
import { migrateData, migrateUI } from './migrate.js';
import { KEY, load, persist, UIKEY } from './storage.js';

export let D = load(KEY) || emptyData();
export const U = migrateUI({ ...uiDefaults(), ...load(UIKEY) });

/** Starts again with no data (another account signs in on this device, or this one signs out). */
export function resetData() {
  D = emptyData();
}

const saveListeners = [];
/** Calls `listener` after every save (cloud sync listens). */
export const onSave = (listener) => saveListeners.push(listener);

/** Saves the data, after stamping what changed, and tells the listeners. */
export function save() {
  stamp(D);
  if (!persist(KEY, D)) toast(T('No se ha podido guardar', 'Could not save'));
  saveListeners.forEach((listener) => listener());
}

/** Saves the choices. If the browser refuses, they last until the page is closed. */
export const saveUI = () => persist(UIKEY, U);

if (migrateData(D)) save();

/** The category with this id, or a stand-in for places whose type was deleted. */
export const cat = (id) =>
  D.cats.find((c) => c.id === id) || { name: T('Sin categoría', 'No type'), color: '#94a3b8' };
export const emo = (c) => c.emoji || '📍';

/** Everyone who has recommended a place, most frequent first. */
export function people() {
  const n = new Map();
  for (const p of D.places) {
    const who = (p.who || '').trim();
    if (who) n.set(who, (n.get(who) || 0) + 1);
  }
  return [...n.keys()].sort((a, b) => n.get(b) - n.get(a) || a.localeCompare(b, 'es'));
}

/** A colour no category uses yet, for a new one. */
export const nextColor = () =>
  PALETTE.find((p) => !D.cats.some((c) => String(c.color || '').toLowerCase() === p)) ||
  PALETTE[D.cats.length % PALETTE.length];
