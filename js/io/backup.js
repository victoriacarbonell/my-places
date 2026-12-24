/** Backups: a JSON file with the places, types, plans and photos, and reading one back. */
import { col, download, today, uid } from '../core/dom.js';
import { PH, setPhoto } from '../core/photos.js';
import { D } from '../core/store.js';

export function downloadBackup() {
  const json = JSON.stringify({ ...D, photos: Object.fromEntries(PH) }, null, 2);
  download(`mis-sitios-${today()}.json`, json, 'application/json');
}

const isPhoto = (v) => typeof v === 'string' && v.startsWith('data:image/');

/** A backed-up place as it is saved here; its photos are those in the backup or already here. */
function placeFrom(p, photos) {
  const place = { ...p, id: p.id || uid() };
  delete place.lists;
  delete place.photoV;
  // Older backups: one photo per place, stored under the place id.
  const keys = Array.isArray(p.photos) ? p.photos : isPhoto(photos[place.id]) ? [place.id] : [];
  place.photos = keys.filter((k) => typeof k === 'string' && (isPhoto(photos[k]) || PH.has(k)));
  return place;
}

/** A backed-up type, if it is new here; its texts and colour are checked, as for any outside data. */
function catFrom(c) {
  if (!c || typeof c.id !== 'string' || D.cats.some((x) => x.id === c.id)) return null;
  return {
    ...c,
    name: String(c.name || '').slice(0, 60),
    emoji: String(c.emoji || '📍').slice(0, 16),
    color: col(c.color),
  };
}

/** Backed-up places replace those with the same id; the rest are added. */
function addPlaces(places, photos) {
  const index = new Map(D.places.map((p, i) => [p.id, i]));
  for (const p of places) {
    if (!p?.name) continue;
    const place = placeFrom(p, photos);
    if (index.has(place.id)) D.places[index.get(place.id)] = place;
    else D.places.push(place);
  }
}

/** Saves the backed-up photos that some place refers to. */
async function addPhotos(photos) {
  const used = new Set(D.places.flatMap((p) => p.photos));
  for (const [k, url] of Object.entries(photos)) if (isPhoto(url) && used.has(k)) await setPhoto(k, url);
}

/**
 * Adds a backup to the data: its places replace those with the same id, and its new types are added.
 * Returns how many places it had. Throws if `text` is not a backup. The caller saves.
 */
export async function importBackup(text) {
  const backup = JSON.parse(text);
  if (!Array.isArray(backup?.places)) throw new Error('Not a backup');
  const photos = backup.photos && typeof backup.photos === 'object' ? backup.photos : {};
  addPlaces(backup.places, photos);
  const cats = Array.isArray(backup.cats) ? backup.cats : [];
  for (const c of cats) {
    const type = catFrom(c); // one at a time: a type repeated in the backup is added once
    if (type) D.cats.push(type);
  }
  await addPhotos(photos);
  return backup.places.length;
}
