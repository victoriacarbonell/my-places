/** The places that pass the filters chosen on this device (U), in the chosen order. */

/** How many filters are on besides the type: tags (all of them), prices (any of them), minimum rating. */
import { T } from './i18n.js';
import { hasTag, tagsOf } from './places.js';
import { dd, me } from './position.js';
import { D, U } from './store.js';

export const moreFilters = () => U.tags.length + U.prices.length + (U.minRate ? 1 : 0);

/** Ways to choose a zone: U.zone is 'all' or '<field>:<value>', e.g. 'city:Murcia'. */
export const ZONES = [
  ['country', T('Países', 'Countries')],
  ['region', T('Regiones', 'Regions')],
  ['city', T('Ciudades', 'Cities')],
];
function inZone(p) {
  if (U.zone === 'all') return true;
  const i = U.zone.indexOf(':');
  return p[U.zone.slice(0, i)] === U.zone.slice(i + 1);
}

const words = (p) =>
  [p.name, p.address, p.city, p.region, p.country, p.notes, p.who, p.dishes, ...tagsOf(p)]
    .join(' ')
    .toLowerCase();

/** One test per filter; a place shows when it passes all of them. */
const TESTS = [
  (p) => !U.cats.length || U.cats.includes(p.cat),
  inZone,
  (p) => U.status === 'all' || p.status === U.status,
  (p) => U.tags.every((t) => hasTag(p, t)),
  (p) => !U.prices.length || U.prices.includes(p.price || 0),
  (p) => !U.minRate || (p.rating || 0) >= U.minRate,
];

const byName = (a, b) => a.name.localeCompare(b.name, 'es');
const SORTS = {
  near: (a, b) => dd(a) - dd(b),
  rating: (a, b) => (b.rating || 0) - (a.rating || 0),
  name: byName,
  // The list is grouped by these; within a group, by name.
  city: byName,
  cat: byName,
  who: byName,
  recent: (a, b) => (b.created || 0) - (a.created || 0),
};
// "Near me" needs to know where you are; until then the newest come first.
const sortOf = (sort) => (sort === 'near' && !me ? SORTS.recent : SORTS[sort] || SORTS.recent);

export function filtered() {
  const q = U.q.trim().toLowerCase();
  const shown = D.places.filter((p) => TESTS.every((test) => test(p)) && (!q || words(p).includes(q)));
  return shown.sort(sortOf(U.sort));
}
