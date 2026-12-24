/** Reading the links people paste or share: Google Maps places and social media videos. */

// Where a full Google Maps URL keeps the coordinates, best first.
const COORDS = [
  /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
  /@(-?\d+\.\d+),(-?\d+\.\d+)/,
  /\/maps\/search\/(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/,
  /[?&](?:q|query|ll|destination)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
];

function placeName(url) {
  const m = url.match(/\/place\/([^/@?]+)/) || url.match(/[?&](?:q|query)=([^&]+)/);
  if (!m) return null;
  try {
    const name = decodeURIComponent(m[1].replace(/\+/g, ' '));
    return /^-?\d+\.\d+,\s*-?\d+\.\d+$/.test(name) ? null : name; // coordinates are not a name
  } catch {
    return null; // a broken %-escape
  }
}

/**
 * The coordinates and the place name in a full Google Maps URL: { lat, lng, name }, each if found.
 * Short links (maps.app.goo.gl) carry neither and cannot be resolved from the browser.
 */
export function parseGmaps(url) {
  const out = {};
  const m = COORDS.map((re) => url.match(re)).find(Boolean);
  if (m) [out.lat, out.lng] = [+m[1], +m[2]];
  const name = placeName(url);
  if (name) out.name = name;
  return out;
}

/**
 * What the Google Maps share sheet copies: "Name\n[address]\nhttps://maps.app.goo.gl/…" (or
 * "Name · address"), or just the URL. Returns { url, name, hint }, or null if there is no link.
 */
export function splitPaste(text) {
  const i = text.search(/https?:\/\//);
  if (i < 0) return null;
  const url = text.slice(i).trim().split(/\s/)[0];
  const lines = text
    .slice(0, i)
    .split(/\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  const [name, hint] = (lines[0] || '').split(' · ');
  return { url, name: name || '', hint: hint || lines[1] || '' };
}

const SOCIAL =
  /^https?:\/\/([^/]+\.)?(instagram\.com|tiktok\.com|youtube\.com|youtu\.be|facebook\.com|fb\.watch|threads\.net|pinterest\.[a-z.]+|pin\.it|x\.com|twitter\.com)\//i;

/** Splits shared text into its social media link (a reel, a TikTok…), if any, and the rest. */
export function splitSocial(text) {
  const social = (text.match(/https?:\/\/\S+/g) || []).find((u) => SOCIAL.test(u)) || '';
  return { social, rest: (social ? text.replace(social, ' ') : text).trim() };
}
