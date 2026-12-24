/*
 * Reading Google Maps lists from Google Takeout. Takeout's "Saved" gives one CSV per list (Title,
 * Note, URL, Comment) and "Saved Places.json" (GeoJSON with coordinates). CSV links carry no
 * coordinates, so after importing, each place is looked up by name (see ui/google-import.js).
 */

// A list's place: { name, note, url, lat, lng, address }.
import { parseCSV } from './csv.js';
import { parseGmaps } from './links.js';
import { unzip } from './zip.js';

function csvPlaces(text) {
  const rows = parseCSV(text);
  if (!rows.length) return null;
  const head = rows[0].map((x) => x.trim().toLowerCase()),
    column = (...names) => head.findIndex((x) => names.includes(x));
  const title = column('title', 'título', 'titulo'),
    note = column('note', 'nota'),
    url = column('url'),
    comment = column('comment', 'comentario');
  if (title < 0 || url < 0) return null;
  return rows.slice(1).map((r) => {
    const link = (r[url] || '').trim(),
      g = parseGmaps(link);
    return {
      name: (r[title] || '').trim() || g.name || '',
      note: [r[note], r[comment]]
        .map((x) => (x || '').trim())
        .filter(Boolean)
        .join('\n'),
      url: link,
      lat: g.lat ?? null,
      lng: g.lng ?? null,
      address: '',
    };
  });
}

// The first of these keys that `o` has a value for ('' if none): Takeout has used several spellings.
const first = (o, ...keys) => keys.map((k) => o[k]).find(Boolean) || '';

function featurePlace(f) {
  const pr = f.properties || {},
    loc = pr.location || pr.Location || {},
    [lng, lat] = (f.geometry?.coordinates || []).map(Number);
  const ok = Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng); // 0,0: no location
  return {
    name: (first(loc, 'name', 'Business Name') || first(pr, 'Title')).trim(),
    note: '',
    url: first(pr, 'google_maps_url', 'Google Maps URL'),
    lat: ok ? lat : null,
    lng: ok ? lng : null,
    address: first(loc, 'address', 'Address'),
  };
}

function jsonPlaces(text) {
  try {
    const j = JSON.parse(text);
    return Array.isArray(j?.features) ? j.features.map(featurePlace) : null;
  } catch {
    return null; // not JSON: not a list
  }
}

/** One file → one list { name, items }, or null if it is not a Takeout list. */
function readTakeout(fileName, text) {
  const name = fileName
    .split('/')
    .pop()
    .replace(/\.(csv|json)$/i, '');
  const places = /\.csv$/i.test(fileName) ? csvPlaces(text) : jsonPlaces(text);
  const items = (places || []).filter((x) => x.name);
  return items.length ? { name, items } : null;
}

/** The Takeout lists in the files chosen (.zip, .csv or .json). Throws if a file cannot be read. */
export async function takeoutLists(files) {
  const lists = [];
  for (const f of files) {
    const parts = /\.zip$/i.test(f.name)
      ? await unzip(await f.arrayBuffer())
      : [{ name: f.name, text: await f.text() }];
    for (const x of parts) {
      const list = readTakeout(x.name, x.text);
      if (list) lists.push(list);
    }
  }
  return lists;
}
