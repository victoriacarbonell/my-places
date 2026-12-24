/*
 * Filling the add form from pasted or shared text: a video link (reel, TikTok…) goes to "Dónde lo
 * descubriste", a map link fills the place, and plain text is searched as the place's name.
 */

// The last link pasted, so the same paste is not applied twice.
import { $ } from '../core/dom.js';
import { T } from '../core/i18n.js';
import { photon } from '../io/geo.js';
import { parseGmaps, splitPaste, splitSocial } from '../io/links.js';
import { autoFill, draft, setAuto } from './draft.js';
import { openForm } from './form.js';
import { bias } from './map.js';
import { geoSearch } from './place-search.js';

let lastPaste = '';
export const forgetPaste = () => {
  lastPaste = '';
};

/** Puts a search result in the draft: its position, and whatever the draft does not have yet. */
export function applyItem(it) {
  Object.assign(draft, { lat: +it.lat.toFixed(6), lng: +it.lng.toFixed(6) });
  draft.address ||= it.address;
  draft.city ||= it.city;
  draft.name ||= it.name;
  if (it.cat && draft._catAuto) draft.cat = it.cat;
}

async function search(name, hint) {
  try {
    const found = hint ? await photon(name + ' ' + hint, bias()) : [];
    return found.length ? found : await photon(name, bias());
  } catch {
    return []; // offline: the person can still search or pick on the map
  }
}

// Short link: no coordinates, so find the place by its name near you.
async function findByName(p, hint) {
  if (!p.name)
    return setAuto(
      T(
        'Este enlace corto no trae el nombre del sitio. Escríbelo y pulsa Buscar.',
        'This short link does not include the place name. Type it and tap Search.',
      ),
    );
  setAuto(T('Buscando “', 'Searching for “') + p.name + '”…', true);
  const items = await search(p.name, hint);
  if (draft !== p) return false; // the form was closed or another place opened meanwhile
  if (!items.length)
    return setAuto(
      T(
        'No lo encuentro en OpenStreetMap. Busca la dirección o usa “Elegir en el mapa”.',
        'I cannot find it in OpenStreetMap. Search for the address or use “Pick on the map”.',
      ),
    );
  applyItem(items[0]);
  p._alts = items.slice(1);
  return true;
}

/** Fills the draft from a pasted Google Maps link (with the name and address the share sheet adds). */
async function fromGoogle(text) {
  const s = splitPaste(text);
  if (!s || s.url === lastPaste) return;
  lastPaste = s.url;
  const p = draft,
    g = parseGmaps(s.url);
  p.gmaps = s.url;
  p.name ||= g.name || s.name;
  if (g.lat != null) Object.assign(p, { lat: g.lat, lng: g.lng });
  openForm(true);
  if (p.lat == null && !(await findByName(p, s.hint))) return;
  await autoFill();
}

const SAVED_VIDEO = T(
  'Enlace del vídeo guardado en «Dónde lo descubriste».',
  'Video link saved in “Where you found it”.',
);
const WHICH_PLACE = T(
  ' Ahora dime qué sitio es: pega su enlace de Google Maps o búscalo por el nombre en Ubicación.',
  ' Now tell me which place it is: paste its Google Maps link or search for it by name under Location.',
);

/** Fills the draft from shared or pasted text. */
export function takeText(text) {
  const p = draft,
    t = (text || '').trim();
  if (!p || !t) return;
  const { social, rest } = splitSocial(t);
  if (social) {
    p.source = social;
    $('#f-gmaps').value = '';
  }
  if (/https?:\/\//.test(rest)) {
    openForm(true);
    fromGoogle(rest);
  } else if (social) {
    p._auto = p.lat != null ? SAVED_VIDEO : SAVED_VIDEO + WHICH_PLACE;
    p._busy = false;
    openForm(true);
  } else {
    // Plain text (e.g. a name shared from a note): use it as the name and search for it.
    p.name ||= rest.split('\n')[0].slice(0, 120);
    openForm(true);
    $('#geoQ').value = p.name;
    geoSearch();
  }
}
