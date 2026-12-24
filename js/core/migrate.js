/** Brings data and choices saved by older versions of the app up to date. */
import { sig } from './changes.js';
import { CATS_V, DEF_CATS, defaultCat, emptySync } from './defaults.js';

function migrateSync(d) {
  d.sync ??= emptySync();
  d.plans ??= [];
  if (!d.sync.seen.l) {
    d.sync.seen.l = {};
    d.sync.pushed.l = {};
  }
  // Photos known to be in the cloud used to be kept per place.
  if (!d.sync.up) {
    const s = d.sync;
    s.up = {};
    for (const id in s.ph || {}) if (s.ph[id]) s.up[id] = 1;
    delete s.ph;
    delete s.have;
  }
}

// One photo per place → a list of photos. The old photo keeps its key (the place id), so its
// cloud file stays where it is. The seen signature is updated so this is not taken as an edit.
function migratePhotos(d) {
  for (const p of d.places) {
    if (Array.isArray(p.photos)) continue;
    const seen = d.sync.seen.p[p.id] !== undefined;
    p.photos = p.photoV ? [p.id] : [];
    delete p.photoV;
    if (seen) d.sync.seen.p[p.id] = sig(p);
  }
}

// v2 added default categories, keeping "Otros" last; v3 gave every category an emoji.
function migrateCats(d) {
  if ((d.catsV || 1) >= CATS_V) return false;
  if ((d.catsV || 1) < 2) {
    for (const c of DEF_CATS) if (!d.cats.some((x) => x.id === c.id)) d.cats.push(defaultCat(c));
    const other = d.cats.findIndex((c) => c.id === 'otro');
    if (other > -1) d.cats.push(d.cats.splice(other, 1)[0]);
  }
  for (const c of d.cats) {
    c.emoji ||= DEF_CATS.find((x) => x.id === c.id)?.emoji || '📍';
    delete c.ic;
  }
  d.catsV = CATS_V;
  return true;
}

// Categories act as the lists; the old free-form lists (e.g. by city) are dropped.
function dropLists(d) {
  if (!d.lists) return false;
  delete d.lists;
  for (const p of d.places) delete p.lists;
  return true;
}

/** Updates saved data in place. Returns whether it changed in a way that should be saved. */
export function migrateData(d) {
  migrateSync(d);
  migratePhotos(d);
  const cats = migrateCats(d);
  const lists = dropLists(d);
  return cats || lists;
}

/** Updates saved choices in place. */
export function migrateUI(u) {
  // Type filter: u.cats lists the selected type ids; empty means all. Older versions kept one in u.cat.
  if (u.cat) u.cats = u.cat === 'all' ? [] : [u.cat];
  for (const k of ['cats', 'tags', 'prices']) if (!Array.isArray(u[k])) u[k] = [];
  delete u.cat;
  delete u.list;
  return u;
}
