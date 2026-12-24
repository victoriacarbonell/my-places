/** OpenStreetMap lookups: Photon (fast search) and Nominatim (addresses and extra details). */

// OSM "key:value" tags → category ids, in order of preference (the first one the user has is used).
// First matching rule wins, so specific rules go first.
import { sleep } from '../core/dom.js';
import { LANG } from '../core/i18n.js';
import { D, save } from '../core/store.js';

const OSM_CAT = [
  ['rest', /^amenity:(restaurant|fast_food|food_court)$/],
  ['bar', /^amenity:(bar|pub|biergarten|nightclub)$/],
  ['cafe', /^amenity:cafe$|^shop:(coffee|tea)$/],
  ['dulces cafe', /^amenity:ice_cream$|^shop:(pastry|confectionery|chocolate|bakery)$/],
  ['vintage tienda', /^shop:(second_hand|antiques|charity|vintage)$/],
  ['libreria tienda', /^shop:books$/],
  ['mercadillo tienda', /^amenity:marketplace$/],
  ['mirador naturaleza', /^tourism:viewpoint$/],
  ['museo', /^tourism:(museum|gallery)$|^amenity:(arts_centre|theatre)$|^historic:/],
  [
    'atraccion museo',
    /^tourism:(attraction|theme_park|zoo|aquarium)$|^leisure:(water_park|escape_game|amusement_arcade)$/,
  ],
  ['playa naturaleza', /^natural:beach$|^leisure:beach_resort$/],
  [
    'naturaleza',
    /^leisure:(park|garden|nature_reserve)$|^natural:|^boundary:(national_park|protected_area)$/,
  ],
  ['alojamiento', /^tourism:(hotel|hostel|guest_house|apartment|motel|camp_site)$/],
  ['taller', /^craft:|^shop:craft$|^amenity:(studio|workshop)$/],
  ['tienda', /^shop:/],
];
/** The user's category for an OSM tag, or null. */
export function catFromOsm(key, value) {
  const tag = key + ':' + value;
  for (const [ids, re] of OSM_CAT) {
    if (!re.test(tag)) continue;
    const id = ids.split(' ').find((x) => D.cats.some((c) => c.id === x));
    if (id) return id;
  }
  return null;
}
/** Address, city, region and country from a Nominatim address. */
export function adminFrom(a) {
  return {
    address: [a.road || a.pedestrian || a.square || a.footway, a.house_number].filter(Boolean).join(' '),
    city: a.city || a.town || a.village || a.municipality || '',
    region: a.state || a.province || '',
    country: a.country || '',
  };
}
const NOM = 'https://nominatim.openstreetmap.org';
async function getJSON(u) {
  const r = await fetch(u);
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
// Nominatim asks for at most 1 request per second: calls queue up behind each other.
let nomNext = 0;
async function nomGet(u) {
  const now = Date.now(),
    wait = Math.max(0, nomNext - now);
  nomNext = now + wait + 1100;
  if (wait) await sleep(wait);
  return getJSON(u);
}
// Photon: fast search biased towards a point `b`. Returns local names, so admin areas are filled later by Nominatim in Spanish.
export async function photon(q, b) {
  const j = await getJSON(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${b.lat}&lon=${b.lng}&limit=6`,
  );
  return (j.features || []).map((f) => {
    const p = f.properties;
    return {
      name: p.name || q,
      lat: f.geometry.coordinates[1],
      lng: f.geometry.coordinates[0],
      address: [p.street, p.housenumber].filter(Boolean).join(' '),
      city: p.city || p.town || p.village || '',
      cat: catFromOsm(p.osm_key, p.osm_value),
    };
  });
}
// Nominatim: the named place within ~400 m of a point, with extra tags (website).
export async function nomNear(name, lat, lng) {
  const d = 0.004,
    vb = [lng - d, lat + d, lng + d, lat - d].join(',');
  const j = await nomGet(
    `${NOM}/search?format=jsonv2&limit=1&addressdetails=1&extratags=1&accept-language=${LANG}&bounded=1&viewbox=${vb}&q=${encodeURIComponent(name)}`,
  );
  return j[0] || null;
}
export const nomReverse = (lat, lng) =>
  nomGet(
    `${NOM}/reverse?format=jsonv2&addressdetails=1&extratags=1&accept-language=${LANG}&zoom=18&lat=${lat}&lon=${lng}`,
  );

/** Places called `q`: Photon near `bias`, or Nominatim anywhere if Photon finds none. Never throws. */
export async function searchPlaces(q, bias) {
  const found = await photon(q, bias).catch(() => []);
  if (found.length) return found;
  try {
    const j = await getJSON(
      `${NOM}/search?format=jsonv2&limit=6&addressdetails=1&accept-language=${LANG}&q=${encodeURIComponent(q)}`,
    );
    return j.map((x) => {
      const a = adminFrom(x.address || {});
      return {
        name: x.name || q,
        lat: +x.lat,
        lng: +x.lon,
        address: a.address,
        city: a.city,
        cat: catFromOsm(x.category, x.type),
      };
    });
  } catch {
    return []; // offline
  }
}

/**
 * Fills city, region and country for places saved before those fields existed: 25 per visit at
 * most, one request a second. Resolves with how many places it looked up.
 */
export async function backfill() {
  const todo = D.places.filter((p) => p.lat != null && !p.country).slice(0, 25);
  for (const p of todo) {
    try {
      const a = adminFrom((await nomReverse(p.lat, p.lng)).address || {});
      for (const k of ['city', 'region', 'country']) if (!p[k] && a[k]) p[k] = a[k];
      save();
    } catch {
      // Offline or busy: this place is tried again next time.
    }
    await sleep(1100);
  }
  return todo.length;
}
