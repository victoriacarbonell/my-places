/*
 * Cloud sync (Supabase). Local-first: the app always reads and writes local data, then syncs in
 * the background. Tables `places`, `categories` and `plans` (one row per item, keyed by
 * user_id + id) and the private `photos` bucket (<user_id>/<photo key>.jpg) are protected by Row
 * Level Security: each user can only reach their own rows and files. See supabase/schema.sql.
 * Sync = pull everything and merge by `updated` (last write wins), then push what differs from
 * the last pushed version, with deletions sent as tombstones (deleted = true).
 */

// t: the key in D.sync; list: where the items live in D.
import { sig } from '../core/changes.js';
import { toast } from '../core/dom.js';
import { T } from '../core/i18n.js';
import { clearPhotos, gcPhotos, PH, phReady, setPhoto } from '../core/photos.js';
import { KEY, persist } from '../core/storage.js';
import { D, resetData, U } from '../core/store.js';
import { openJoin } from '../ui/join.js';
import { renderAll } from '../ui/views.js';
import { sb, session, setSession } from './client.js';
import { catFromRow, catRow, placeFromRow, placeRow, planFromRow, planRow } from './rows.js';
import { refreshShared, saveSL, setShared, SL } from './shared.js';

const TABLES = [
  { t: 'c', table: 'categories', list: () => D.cats, fromRow: catFromRow, toRow: catRow },
  { t: 'p', table: 'places', list: () => D.places, fromRow: placeFromRow, toRow: placeRow },
  { t: 'l', table: 'plans', list: () => D.plans, fromRow: planFromRow, toRow: planRow },
];

const photoPath = (key) => `${session.user.id}/${key}.jpg`;
const blobToDataURL = (b) =>
  new Promise((resolve, reject) => {
    const f = new FileReader();
    f.onload = () => resolve(f.result);
    f.onerror = reject;
    f.readAsDataURL(b);
  });

// Supabase answers at most a fixed number of rows per request (1000 by default), so tables are
// read in pages, in a stable order, until the count it reports has been reached.
export async function selectAll(table, ...order) {
  const rows = [];
  for (;;) {
    let q = sb.from(table).select('*', { count: 'exact' });
    for (const c of order) q = q.order(c);
    const { data, error, count } = await q.range(rows.length, rows.length + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data?.length || rows.length >= (count ?? 0)) return rows;
  }
}

/** Merges the cloud rows of one table into the local list. Returns whether anything changed. */
function merge({ t, list, fromRow }, rows) {
  const S = D.sync,
    arr = list();
  let changed = false;
  for (const r of rows) {
    const i = arr.findIndex((o) => o.id === r.id),
      local = arr[i];
    if (local && (local.updated || 0) > (+r.updated || 0)) continue; // local edit is newer: it will be pushed
    if (!local && S.pushed[t][r.id] && !r.deleted) continue; // deleted here, not pushed yet
    if (r.deleted) {
      if (local) arr.splice(i, 1);
      delete S.pushed[t][r.id];
      continue;
    }
    const o = fromRow(r);
    if (local) arr[i] = o;
    else arr.push(o);
    S.seen[t][o.id] = S.pushed[t][o.id] = sig(o);
    changed = true;
  }
  return changed;
}

// Types keep the cloud's order.
function reorderCats() {
  D.cats.sort((a, b) => (a.pos ?? 1e9) - (b.pos ?? 1e9));
  D.cats.forEach((c, i) => {
    c.pos = i;
    D.sync.seen.c[c.id] = sig(c);
  });
}

// Photos are never changed in place (a new photo gets a new key), so a key is downloaded once.
async function downloadPhotos() {
  gcPhotos();
  const missing = D.places.flatMap((p) => p.photos || []).filter((k) => !PH.has(k));
  for (const k of missing) {
    const { data, error } = await sb.storage.from('photos').download(photoPath(k));
    if (error || !data) continue; // not uploaded yet from the other device: next time
    await setPhoto(k, await blobToDataURL(data));
    D.sync.up[k] = 1;
  }
}

async function pull() {
  const rows = await Promise.all(TABLES.map(({ table }) => selectAll(table, 'id')));
  const changed = TABLES.map((table, i) => merge(table, rows[i]));
  if (changed[0]) reorderCats();
  await downloadPhotos();
}

// New photos first, so a row never points to a file that is not there yet.
async function uploadPhotos() {
  const fresh = D.places.flatMap((p) => p.photos || []).filter((k) => !D.sync.up[k] && PH.has(k));
  for (const k of fresh) {
    const blob = await (await fetch(PH.get(k))).blob();
    const { error } = await sb.storage
      .from('photos')
      .upload(photoPath(k), blob, { upsert: true, contentType: 'image/jpeg' });
    if (error) throw error;
    D.sync.up[k] = 1;
  }
}

/** Sends what changed in one table since it was last pushed, and tombstones for what was deleted. */
async function pushTable({ t, table, list, toRow }, now) {
  const pushed = D.sync.pushed[t],
    user = session.user.id,
    arr = list();
  const live = new Set(arr.map((o) => o.id));
  // Signatures are taken now, before the upload: an edit made while it is on its way must
  // still count as not pushed, or it would never be sent.
  const changed = arr.map((o, i) => ({ o, i, s: sig(o) })).filter((x) => pushed[x.o.id] !== x.s);
  const gone = Object.keys(pushed).filter((id) => !live.has(id));
  if (!changed.length && !gone.length) return;
  const rows = changed.map((x) => toRow(x.o, user, x.i));
  const tombs = gone.map((id) => ({ user_id: user, id, deleted: true, updated: now }));
  const { error } = await sb.from(table).upsert([...rows, ...tombs], { onConflict: 'user_id,id' });
  if (error) throw error;
  for (const x of changed) pushed[x.o.id] = x.s;
  for (const id of gone) delete pushed[id];
}

// Then remove the cloud files of photos no place uses any more.
async function removeDeadPhotos() {
  const live = new Set(D.places.flatMap((p) => p.photos || [])),
    dead = Object.keys(D.sync.up).filter((k) => !live.has(k));
  if (!dead.length) return;
  const { error } = await sb.storage.from('photos').remove(dead.map(photoPath));
  if (!error) for (const k of dead) delete D.sync.up[k];
}

async function push() {
  const now = Date.now();
  await uploadPhotos();
  for (const table of TABLES) await pushTable(table, now);
  await removeDeadPhotos();
}

let syncing = false,
  again = false,
  timer = null,
  failed = false;

export async function sync() {
  if (!sb || !session) return;
  if (syncing) {
    again = true; // run once more when this one ends
    return;
  }
  syncing = true;
  try {
    await phReady.catch(() => null); // without photos, sync the rest
    await pull();
    await push();
    D.sync.last = Date.now();
    persist(KEY, D); // not save(): that would stamp the items and schedule another sync
    failed = false;
    renderAll();
  } catch {
    if (!failed)
      toast(T('No se ha podido sincronizar. Lo reintentaré.', 'Could not sync. I will try again.'));
    failed = true;
  } finally {
    syncing = false;
    if (again) {
      again = false;
      scheduleSync();
    }
  }
}

/** Syncs a moment after the last change, so a burst of changes is sent at once. */
export function scheduleSync() {
  if (!sb || !session) return;
  clearTimeout(timer);
  timer = setTimeout(sync, 1200);
}

// Another account used this device before: start clean.
async function forgetOtherAccount(user) {
  if (D.sync.owner && D.sync.owner !== user) {
    resetData();
    await clearPhotos();
  }
  D.sync.owner = user;
  if (SL.owner && SL.owner !== user) {
    setShared(null);
    saveSL();
    delete U.slist;
  }
}

/** Signed in, out, or the session was refreshed. */
export async function onSession(s) {
  const was = session?.user.id;
  setSession(s);
  if (!s) return;
  await forgetOtherAccount(s.user.id);
  if (was === s.user.id) return; // only a refreshed token
  renderAll();
  sync();
  refreshShared().catch(() => null); // offline: the lists are shown as they were
  if (U.joinCode) openJoin();
}
