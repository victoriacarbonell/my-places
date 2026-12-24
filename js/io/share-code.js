/*
 * The places inside a shared link. They travel in the link itself, compressed in the #fragment,
 * so no server is involved and nothing is sent anywhere until the person shares the link.
 * Format v1: { v: 1, by, n?: plan name, c: [[type name, emoji, colour]], p: [place as an array] }.
 */
import { cleanPoint, cleanTags, isoDay, num, str } from '../core/clean.js';
import { T } from '../core/i18n.js';
import { tagsOf } from '../core/places.js';
import { cat, emo } from '../core/store.js';
import { firstChar } from '../core/text.js';

export const MAX_SHARE = 150;
const MAX_BYTES = 2e6;

const b64u = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64u = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** `o` as text for a link: 'z' + deflated JSON in base64url, or 'j' + plain JSON where there is no CompressionStream. */
export async function packShare(o) {
  const raw = new TextEncoder().encode(JSON.stringify(o));
  if (typeof CompressionStream === 'undefined') return 'j' + b64u(raw);
  const z = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return 'z' + b64u(new Uint8Array(await new Response(z).arrayBuffer()));
}

// Reads at most 2 MB, so a crafted link cannot exhaust memory.
async function inflate(bytes) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      reader.cancel();
      throw new Error('too big');
    }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

export async function unpackShare(t) {
  if (t[0] !== 'z' && t[0] !== 'j') throw new Error('format');
  const raw = unb64u(t.slice(1));
  const bytes = t[0] === 'z' ? await inflate(raw) : raw;
  return JSON.parse(new TextDecoder().decode(bytes));
}

// The order of a place's fields in a link.
const PLACE_FIELDS = ['address', 'city', 'region', 'country', 'gmaps', 'web', 'source'];

function placeArray(x, type, include) {
  const text = (k) => x[k] || '',
    mine = (k) => (include.notes ? text(k) : '');
  const rating = include.rate ? x.rating || 0 : 0;
  const head = [x.name, type, x.lat, x.lng, ...PLACE_FIELDS.map(text), mine('notes'), rating];
  return [...head, text('hours'), tagsOf(x), x.price || 0, mine('dishes'), text('starts'), text('ends')];
}

/** What goes in the link for `places`. `include`: { notes, rate } — whether to add your notes and stars. */
export function shareData(places, by, planName, include) {
  const index = new Map(),
    c = [];
  const p = places.map((x) => {
    if (!index.has(x.cat)) {
      const k = cat(x.cat);
      index.set(x.cat, c.length);
      c.push([k.name, emo(k), k.color]);
    }
    return placeArray(x, index.get(x.cat), include);
  });
  return planName ? { v: 1, by, c, p, n: planName } : { v: 1, by, c, p };
}

const OTHER = () => ({ name: T('Otros', 'Other'), emoji: '📍' });
const readType = (x) =>
  Array.isArray(x)
    ? { name: str(x[0], 60) || OTHER().name, emoji: firstChar(str(x[1], 20)) || '📍' }
    : OTHER();

const readPlace = (x, types) => ({
  name: str(x[0], 120),
  c: types[x[1]] || OTHER(),
  ...cleanPoint(x[2], x[3]),
  address: str(x[4], 200),
  city: str(x[5], 100),
  region: str(x[6], 100),
  country: str(x[7], 100),
  gmaps: str(x[8], 2000),
  web: str(x[9], 500),
  source: str(x[10], 500),
  notes: str(x[11], 2000),
  rating: Math.round(num(x[12], 0, 5) || 0),
  hours: str(x[13], 300),
  tags: cleanTags(x[14]),
  price: Math.round(num(x[15], 0, 4) || 0),
  dishes: str(x[16], 2000),
  starts: isoDay(x[17]),
  ends: isoDay(x[18]),
});

/** A link's data, checked and trimmed (it comes from someone else): { by, plan, places }. Throws if it is not one. */
export function readShare(d) {
  if (d?.v !== 1 || !Array.isArray(d.p)) throw new Error('format');
  const types = (Array.isArray(d.c) ? d.c : []).slice(0, 100).map(readType);
  const places = d.p
    .slice(0, MAX_SHARE)
    .filter(Array.isArray)
    .map((x) => readPlace(x, types))
    .filter((p) => p.name);
  return { by: str(d.by, 60), plan: str(d.n, 80), places };
}
