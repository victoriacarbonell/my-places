/*
 * "¿Dónde vamos hoy?": one place picked at random among those that fit what you fancy.
 * Places that are over, or have not started yet, never come up; "closed now" only drops the
 * places whose hours say so (unknown hours still count).
 */

/** What you fancy, as saved in U.pick. dist: km (0 = any); price: the most (0 = any). */
import { openState } from './hours.js';
import { evState, hasTag } from './places.js';
import { dd } from './position.js';
import { D } from './store.js';

export const PICK0 = () => ({ what: 'want', cats: [], dist: 0, open: true, price: 0, tags: [] });

const favourite = (p) => p.status === 'been' && (p.again === 'yes' || (p.rating || 0) >= 4);
const KINDS = { want: (p) => p.status === 'want', fav: favourite, any: () => true };

const TESTS = [
  (p, o) => (KINDS[o.what] || KINDS.any)(p),
  (p, o) => !o.cats.length || o.cats.includes(p.cat),
  (p, o) => !o.dist || dd(p) <= o.dist,
  (p, o) => !o.open || openState(p)?.open !== false,
  (p, o) => !o.price || (p.price || 0) <= o.price,
  (p, o) => o.tags.every((t) => hasTag(p, t)),
  (p) => {
    const e = evState(p);
    return !e?.ended && !e?.future;
  },
];

/** The places that fit the choices `o`. */
export const pickPool = (o) => D.places.filter((p) => TESTS.every((test) => test(p, o)));

/**
 * One place of the pool at random. `seen` lists the ids already shown, newest last: a place does
 * not come up again until all have, and then not the one just shown. Updates `seen`.
 */
export function pickFrom(pool, seen) {
  let left = pool.filter((p) => !seen.includes(p.id));
  if (!left.length) {
    const last = seen.at(-1);
    seen.length = 0;
    left = pool.length > 1 ? pool.filter((p) => p.id !== last) : pool;
  }
  const p = left[Math.floor(Math.random() * left.length)];
  seen.push(p.id);
  return p;
}
