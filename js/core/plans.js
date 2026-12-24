/** Plans: places for a day or a trip, in visiting order. */
import { dist, me } from './position.js';
import { D } from './store.js';
import { compareText } from './text.js';

export const plan = (id) => D.plans.find((l) => l.id === id);

/** The plan's places, in order (those deleted since are left out). */
export const planPlaces = (l) =>
  l ? l.items.map((id) => D.places.find((p) => p.id === id)).filter(Boolean) : [];

/** Plans with a date first, soonest first; then the rest by name. */
export const sortedPlans = () =>
  D.plans
    .slice()
    .sort((a, b) => compareText(a.date || '9', b.date || '9') || a.name.localeCompare(b.name, 'es'));

// Directions in Google Maps through every stop (Google takes up to 9 stops in between).
export function planRoute(places) {
  const stops = places
    .filter((p) => p.lat != null)
    .slice(0, 10)
    .map((p) => p.lat + ',' + p.lng);
  if (!stops.length) return '';
  const last = stops.pop();
  const via = stops.length ? '&waypoints=' + encodeURIComponent(stops.join('|')) : '';
  return 'https://www.google.com/maps/dir/?api=1&destination=' + last + via;
}

/**
 * Nearest-neighbour order, starting from you if your location is known, else from the first stop.
 * Places with no location go last, as they were.
 */
export function nearestOrder(places) {
  const left = places.filter((p) => p.lat != null),
    order = [];
  let here = me || left[0];
  while (left.length) {
    let k = 0;
    left.forEach((p, i) => {
      if (dist(here, p) < dist(here, left[k])) k = i;
    });
    here = left.splice(k, 1)[0];
    order.push(here);
  }
  return [...order, ...places.filter((p) => p.lat == null)];
}
