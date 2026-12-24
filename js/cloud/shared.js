/*
 * Shared lists (Supabase): lists that several people add places to. Unlike your own places they
 * belong to the cloud: the app keeps a copy (SKEY) to show them offline, but reloads them from
 * Supabase whenever it can, and every change is sent straight away. Tables shared_lists,
 * shared_members and shared_places are protected by Row Level Security: only members can read a
 * list, and people join with its invite link (#j=<code>), through the join_shared_list function.
 * The owner can make a new link, which stops the old one working. See supabase/schema.sql.
 * The screens are in ui/shared-*.js.
 */
import { cleanPoint, cleanTags, num, str } from '../core/clean.js';
import { toast, uid } from '../core/dom.js';
import { T } from '../core/i18n.js';
import { blankPlace, samePlace, tagsOf } from '../core/places.js';
import { load, persist, SKEY } from '../core/storage.js';
import { cat, emo, U } from '../core/store.js';
import { firstChar } from '../core/text.js';
import { addCat } from '../ui/categories.js';
import { renderMap } from '../ui/map.js';
import { syncControls } from '../ui/views.js';
import { sb, session } from './client.js';
import { selectAll } from './sync.js';

const NO_LISTS = () => ({ owner: null, lists: [], members: [], places: [] });
/** The copy of the lists you are in: { owner: whose copy it is, lists, members, places }. */
export let SL = load(SKEY) || NO_LISTS();
export const setShared = (v) => {
  SL = v || NO_LISTS();
};
export const saveSL = () => persist(SKEY, SL);

export const meId = () => session?.user.id;
/** The lists, if the copy is the signed-in person's. */
export const myLists = () => (SL.owner === meId() ? SL.lists : []);
export const slist = (id) => SL.lists.find((l) => l.id === id);
export const isOwner = (l) => !!l && l.owner === meId();
/** A list's places, newest first. */
export const slPlaces = (id) =>
  SL.places.filter((p) => p.list_id === id).sort((a, b) => ((a.created || '') < (b.created || '') ? 1 : -1));
/** A list's members, in the order they joined. */
export const slMembers = (id) =>
  SL.members.filter((m) => m.list_id === id).sort((a, b) => ((a.joined || '') < (b.joined || '') ? -1 : 1));
export const inList = (id, p) => slPlaces(id).some((x) => samePlace(x, p));

/** The name the others see. */
export function myName() {
  const u = session?.user,
    m = u?.user_metadata || {};
  return String(m.full_name || m.name || (u?.email || '').split('@')[0] || '').slice(0, 60);
}

/** A new invite code: 24 random hex characters. */
export const newCode = () =>
  [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Reloads the lists from the cloud. Resolves with false if not signed in; throws if offline. */
export async function refreshShared() {
  if (!sb || !session) return false;
  const [lists, members, places] = await Promise.all([
    selectAll('shared_lists', 'id'),
    selectAll('shared_members', 'list_id', 'user_id'),
    selectAll('shared_places', 'list_id', 'id'),
  ]);
  setShared({ owner: meId(), lists, members, places });
  saveSL();
  if (U.slist && !slist(U.slist)) delete U.slist;
  renderMap();
  syncControls();
  return true;
}

/** Runs a change in the cloud, then reloads the lists. Resolves with false (after a message) if it failed. */
export async function slDo(query, fail) {
  try {
    const { error } = await query;
    if (error) throw error;
    await refreshShared();
    return true;
  } catch {
    toast(
      fail ||
        T(
          'No se ha podido guardar el cambio. ¿Tienes conexión?',
          'Could not save the change. Are you online?',
        ),
      4000,
    );
    return false;
  }
}

const cut = (p, k, max) => (p[k] || '').slice(0, max);

/** A copy of one of your places for a shared list. Notes only if you say so; photos never. */
export function toShared(p, listId, notes) {
  const c = cat(p.cat);
  return {
    list_id: listId,
    id: uid(),
    by_name: myName(),
    name: p.name.slice(0, 120),
    cat_name: c.name.slice(0, 60),
    emoji: emo(c),
    color: c.color,
    lat: p.lat,
    lng: p.lng,
    address: cut(p, 'address', 200),
    city: cut(p, 'city', 100),
    region: cut(p, 'region', 100),
    country: cut(p, 'country', 100),
    gmaps: cut(p, 'gmaps', 2000),
    web: cut(p, 'web', 500),
    hours: cut(p, 'hours', 300),
    price: p.price || 0,
    tags: tagsOf(p),
    notes: notes ? cut(p, 'notes', 2000) : '',
    dishes: notes ? cut(p, 'dishes', 2000) : '',
  };
}

/** A place of a shared list as one of yours (someone else wrote it: checked and trimmed). */
export function fromShared(sp) {
  const type = addCat(str(sp.cat_name, 60) || T('Otros', 'Other'), firstChar(str(sp.emoji, 20)) || '📍');
  return {
    ...blankPlace(),
    id: uid(),
    name: str(sp.name, 120),
    cat: type.id,
    web: str(sp.web, 500),
    gmaps: str(sp.gmaps, 2000),
    notes: str(sp.notes, 2000),
    address: str(sp.address, 200),
    city: str(sp.city, 100),
    region: str(sp.region, 100),
    country: str(sp.country, 100),
    ...cleanPoint(sp.lat, sp.lng),
    who: str(sp.by_name, 60),
    hours: str(sp.hours, 300),
    tags: cleanTags(sp.tags),
    price: Math.round(num(sp.price, 0, 4) || 0),
    dishes: str(sp.dishes, 2000),
    created: Date.now(),
  };
}
