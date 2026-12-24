/** Reading a place's tags, price and dates. */
import { EN, LOC, T } from './i18n.js';
import { dist } from './position.js';
import { D } from './store.js';
import { compareText, normName, sameName } from './text.js';

export const tagsOf = (p) => (Array.isArray(p.tags) ? p.tags : []);

/** Tags offered before the person has any of their own. */
export const DEF_TAGS = EN
  ? [
      'terrace',
      'dog friendly',
      'gluten free',
      'vegan',
      'great views',
      'date night',
      'kid friendly',
      'for groups',
      'book ahead',
    ]
  : [
      'terraza',
      'admite perros',
      'sin gluten',
      'vegano',
      'buenas vistas',
      'para una cita',
      'con niños',
      'para grupos',
      'reservar antes',
    ];

/** Every tag in use, most used first; the same tag with other capitals or accents counts once. */
export function allTags() {
  const count = new Map();
  for (const p of D.places)
    for (const tag of tagsOf(p)) {
      const k = normName(tag);
      const seen = count.get(k);
      if (seen) seen.n++;
      else count.set(k, { tag, n: 1 });
    }
  return [...count.values()].sort((a, b) => b.n - a.n || a.tag.localeCompare(b.tag, 'es')).map((x) => x.tag);
}
export const sameTag = (a, b) => normName(a) === normName(b);
export const hasTag = (p, tag) => tagsOf(p).some((x) => sameTag(x, tag));

export const PRICES = ['€', '€€', '€€€', '€€€€'];
export const priceTxt = (n) => (n ? PRICES[n - 1] : '');

/** A 'YYYY-MM-DD' date as a local Date at midnight. */
export const dayOf = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const shortDay = (iso) =>
  dayOf(iso).toLocaleDateString(LOC, { day: 'numeric', month: 'short' }).replace('.', '');
/** Days from today to a 'YYYY-MM-DD' date (negative if it is past). */
export const daysTo = (iso) => {
  const t = new Date();
  return Math.round((dayOf(iso) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5);
};

function endsText(days, iso) {
  if (days === 0) return T('Último día: hoy', 'Last day: today');
  if (days === 1) return T('Acaba mañana', 'Ends tomorrow');
  if (days <= 7) return T(`Acaba en ${days} días`, `Ends in ${days} days`);
  return T('Hasta el ', 'Until ') + shortDay(iso);
}

/** For places that are only on for some dates (a Christmas market, an exhibition): where they are today. */
export function evState(p) {
  if (!p.starts && !p.ends) return null;
  if (p.ends && daysTo(p.ends) < 0) return { ended: true, text: T('Ya terminó', 'It is over') };
  if (p.starts && daysTo(p.starts) > 0)
    return { future: true, text: T('Empieza el ', 'Starts on ') + shortDay(p.starts) };
  if (!p.ends) return { on: true, text: T('Desde el ', 'Since ') + shortDay(p.starts) };
  const days = daysTo(p.ends);
  return { on: true, soon: days <= 7, days, text: endsText(days, p.ends) };
}

/** "3 dic – 6 ene", "hasta el 6 ene" or "desde el 3 dic". */
export function dateRange(p) {
  if (p.starts && p.ends) return shortDay(p.starts) + ' – ' + shortDay(p.ends);
  if (p.ends) return T('hasta el ', 'until ') + shortDay(p.ends);
  return T('desde el ', 'from ') + shortDay(p.starts);
}

/** Places to visit that end within a week, soonest first. */
export const endingSoon = () =>
  D.places.filter((p) => p.status === 'want' && evState(p)?.soon).sort((a, b) => compareText(a.ends, b.ends));

/** Every field of a place, empty. The caller adds the id, `created` and what it knows. */
export const blankPlace = () => ({
  name: '',
  cat: 'otro',
  rating: 0,
  status: 'want',
  web: '',
  gmaps: '',
  source: '',
  notes: '',
  address: '',
  city: '',
  region: '',
  country: '',
  lat: null,
  lng: null,
  photos: [],
  who: '',
  visited: '',
  again: '',
  hours: '',
  tags: [],
  price: 0,
  dishes: '',
  starts: '',
  ends: '',
});

/** The saved place that is `p` already: same name, and less than 300 m away if both have a location. */
export const dupOf = (p) =>
  D.places.find(
    (x) =>
      x.name.toLowerCase() === p.name.toLowerCase() && (x.lat == null || p.lat == null || dist(x, p) < 0.3),
  );

/** Probably the same place: a similar name (see sameName), and less than 300 m apart if both have a location. */
export const samePlace = (a, b) =>
  sameName(a.name, b.name) && (a.lat == null || b.lat == null || dist(a, b) < 0.3);
