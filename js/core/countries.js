/*
 * Countries: their codes and names, and which one a place is in.
 * Country outlines: Natural Earth 1:110m (public domain), in assets/world.json, loaded on first use.
 * A place's country comes from its saved country name; if it has none, from its coordinates.
 * Very small countries (Andorra, Malta…) have no outline at this scale, so they are only listed.
 */

// ISO 3166-1 alpha-2 codes, two letters each.
import { LANG } from './i18n.js';
import { normName } from './text.js';

const A2 =
  'ADAEAFAGAIALAMAOAQARASATAUAWAXAZBABBBDBEBFBGBHBIBJBLBMBNBOBQBRBSBTBVBWBYBZCACCCDCFCGCHCICKCLCMCNCOCRCUCVCWCXCYCZDEDJDKDMDODZECEEEGEHERESETFIFJFKFMFOFRGAGBGDGEGFGGGHGIGLGMGNGPGQGRGSGTGUGWGYHKHMHNHRHTHUIDIEILIMINIOIQIRISITJEJMJOJPKEKGKHKIKMKNKPKRKWKYKZLALBLCLILKLRLSLTLULVLYMAMCMDMEMFMGMHMKMLMMMNMOMPMQMRMSMTMUMVMWMXMYMZNANCNENFNGNINLNONPNRNUNZOMPAPEPFPGPHPKPLPMPNPRPSPTPWPYQARERORSRURWSASBSCSDSESGSHSISJSKSLSMSNSOSRSSSTSVSXSYSZTCTDTFTGTHTJTKTLTMTNTOTRTTTVTWTZUAUGUMUSUYUZVAVCVEVGVIVNVUWFWSXKYEYTZAZMZW';

/** The flag emoji of a country code ('ES' → 🇪🇸). */
export const flag = (code) => String.fromCodePoint(...[...code].map((x) => 127397 + x.charCodeAt(0)));

const displayNames = (lang) => {
  try {
    return new Intl.DisplayNames([lang], { type: 'region' });
  } catch {
    return null; // a browser without that language
  }
};
const nameIn = (names, code) => {
  try {
    return names.of(code);
  } catch {
    return null; // a code this browser does not know
  }
};

// Longer forms that OpenStreetMap sometimes uses.
const OTHER_NAMES = [
  ['estados unidos de america', 'US'],
  ['united states of america', 'US'],
  ['reino unido de gran bretana e irlanda del norte', 'GB'],
  ['republica checa', 'CZ'],
  ['chequia', 'CZ'],
  ['paises bajos', 'NL'],
  ['holanda', 'NL'],
];

let codeByName = null;
/** Normalised country name, in the languages people here write → code. */
function countryCodes() {
  if (codeByName) return codeByName;
  codeByName = new Map();
  for (const names of ['es', 'en', 'pt', 'fr', 'it', 'de', 'ca'].map(displayNames).filter(Boolean))
    for (let i = 0; i < A2.length; i += 2) {
      const code = A2.slice(i, i + 2),
        name = nameIn(names, code);
      const k = normName(name);
      if (name && name !== code && !codeByName.has(k)) codeByName.set(k, code);
    }
  for (const [name, code] of OTHER_NAMES) codeByName.set(name, code);
  return codeByName;
}

const here = displayNames(LANG);
/** The country's name in the app's language. */
export const countryName = (code) => (here && nameIn(here, code)) || code;

// Ray casting: whether the point is inside the ring.
function inRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i],
      [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// A polygon is its outline and then its holes.
const inPolygon = (x, y, polygon) =>
  inRing(x, y, polygon[0]) && !polygon.slice(1).some((h) => inRing(x, y, h));

/** The code of the country the place is in, or null. `world`: the outlines, if they are loaded. */
export function countryOf(p, world) {
  const code = countryCodes().get(normName(p.country));
  if (code) return code;
  if (!world || p.lat == null) return null;
  for (const c in world) if (world[c].some((polygon) => inPolygon(p.lng, p.lat, polygon))) return c;
  return null;
}

let loading = null;
/** The outlines, { code: MultiPolygon coordinates }. Loaded once; tried again if it failed. */
export function loadWorld() {
  loading ??= fetch('assets/world.json')
    .then((r) => {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    })
    .then((j) => j.c)
    .catch((e) => {
      loading = null;
      throw e;
    });
  return loading;
}
