/*
 * The place being added or edited in the form, and filling it in from OpenStreetMap.
 * Working fields, removed when it is saved: _catAuto (its type can still be guessed), _auto and
 * _busy (the message under the link box), _alts (other search results), _ph and _new (photos).
 */
import { $, sleep } from '../core/dom.js';
import { T } from '../core/i18n.js';
import { blankPlace } from '../core/places.js';
import { U } from '../core/store.js';
import { adminFrom, catFromOsm, nomNear, nomReverse } from '../io/geo.js';
import { openForm } from './form.js';

export let draft = null;
export const setDraft = (p) => {
  draft = p;
};

/** A new place; in the type chosen in the filter, if only one is. */
export function newDraft() {
  const one = U.cats.length === 1;
  return { ...blankPlace(), id: null, cat: one ? U.cats[0] : 'otro', _catAuto: !one, _auto: '' };
}

/** The message under the link box. `busy`: with a spinner, while something is being looked up. */
export function setAuto(message, busy) {
  draft._auto = message;
  draft._busy = !!busy;
  const el = $('#f-auto');
  if (!el) return;
  el.textContent = message;
  el.hidden = !message;
  el.classList.toggle('busy', !!busy);
}

// The named place near the point if there is one, else what is at the point.
async function lookUp(p) {
  const named = p.name ? await nomNear(p.name, p.lat, p.lng).catch(() => null) : null;
  if (named) return named;
  await sleep(1000); // Nominatim asks for at most 1 request a second
  return nomReverse(p.lat, p.lng).catch(() => null);
}

// Fills the empty fields; returns whether it found any (the region alone does not count).
function fillIn(p, info) {
  const a = adminFrom(info.address || {}),
    tags = info.extratags || {};
  const web = tags.website || tags['contact:website'] || tags.url || tags['contact:instagram'];
  const found = { ...a, web, hours: tags.opening_hours, name: info.name };
  let filled = false;
  for (const [k, v] of Object.entries(found))
    if (v && !p[k]) {
      p[k] = v;
      filled ||= k !== 'region';
    }
  return filled;
}

// Its type, unless the person chose one.
function guessType(p, info) {
  const type = catFromOsm(info.category, info.type);
  if (!type || !p._catAuto || p.cat === type) return false;
  p.cat = type;
  return true;
}

/** Fills the empty fields of the draft from OpenStreetMap around its coordinates, and shows it. */
export async function autoFill() {
  const p = draft;
  if (p?.lat == null) return;
  setAuto(T('Buscando los datos del sitio…', 'Looking up the place…'), true);
  const info = await lookUp(p);
  if (draft !== p) return; // closed, or another place opened meanwhile
  const found = info && [fillIn(p, info), guessType(p, info)].some(Boolean);
  p._auto =
    found || p.address
      ? T(
          'Datos completados desde OpenStreetMap. Revisa que esté todo bien.',
          'Details filled in from OpenStreetMap. Check that everything is right.',
        )
      : T(
          'Ubicación puesta. El resto de datos no aparece en OpenStreetMap: complétalos a mano.',
          'Location set. The other details are not in OpenStreetMap: fill them in yourself.',
        );
  p._busy = false;
  openForm(true);
}
