/** How places, types and plans are stored in Supabase: app object ↔ table row. */
import { col } from '../core/dom.js';
import { tagsOf } from '../core/places.js';

const PLACE_COLS = [
  'name',
  'cat',
  'rating',
  'status',
  'web',
  'gmaps',
  'source',
  'notes',
  'address',
  'city',
  'region',
  'country',
  'lat',
  'lng',
  'who',
  'visited',
  'again',
  'hours',
  'dishes',
  'starts',
  'ends',
];
const strings = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []);

export function placeRow(p, user) {
  const r = Object.fromEntries(PLACE_COLS.map((k) => [k, p[k] ?? null]));
  return Object.assign(r, {
    user_id: user,
    id: p.id,
    name: p.name || '',
    rating: p.rating || 0,
    status: p.status || 'want',
    photos: p.photos || [],
    photo_v: p.photos?.length ? 1 : 0,
    tags: tagsOf(p),
    price: p.price || 0,
    created: p.created || 0,
    updated: p.updated || 0,
    deleted: false,
  });
}

export function placeFromRow(r) {
  const p = Object.fromEntries(PLACE_COLS.map((k) => [k, r[k] ?? (k === 'lat' || k === 'lng' ? null : '')]));
  // Rows written before several photos were allowed only have photo_v: their photo's key is the place id.
  const photos = strings(r.photos);
  return Object.assign(p, {
    id: r.id,
    created: +r.created || 0,
    updated: +r.updated || 0,
    photos: photos.length || !+r.photo_v ? photos : [r.id],
    rating: r.rating || 0,
    status: r.status || 'want',
    tags: strings(r.tags),
    price: r.price || 0,
  });
}

export const catRow = (c, user, position) => ({
  user_id: user,
  id: c.id,
  name: c.name || '',
  color: c.color || '#94a3b8',
  emoji: c.emoji || '📍',
  position,
  updated: c.updated || 0,
  deleted: false,
});

export const catFromRow = (r) => ({
  id: r.id,
  name: r.name,
  color: col(r.color),
  emoji: r.emoji || '📍',
  pos: r.position,
  updated: +r.updated || 0,
});

export const planRow = (l, user) => ({
  user_id: user,
  id: l.id,
  name: l.name || '',
  date: l.date || '',
  items: l.items || [],
  updated: l.updated || 0,
  deleted: false,
});

export const planFromRow = (r) => ({
  id: r.id,
  name: r.name || '',
  date: r.date || '',
  items: strings(r.items),
  updated: +r.updated || 0,
});
