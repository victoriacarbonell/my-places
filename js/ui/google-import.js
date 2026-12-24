/** Importing Google Maps lists (from Google Takeout): choosing the lists, then finding each place. */
import { $, esc, sleep, toast, uid } from '../core/dom.js';
import { nPlaces, T } from '../core/i18n.js';
import { blankPlace, dupOf } from '../core/places.js';
import { D, save, U } from '../core/store.js';
import { normName, sameName } from '../core/text.js';
import { photon } from '../io/geo.js';
import { takeoutLists } from '../io/takeout.js';
import { bias, fitAll } from './map.js';
import { closeSheet, openSheet } from './sheet.js';
import { fillAreas, renderAll, setView } from './views.js';

const STATUSES = () => [
  ['want', T('Pendientes', 'To visit')],
  ['been', T('Ya he ido', 'Been there')],
];

const listHTML = (
  l,
  i,
) => `<div class="gml"><label><input type="checkbox" data-on="${i}"${l.on ? ' checked' : ''}> <b>${esc(l.name)}</b> <small>${l.items.length}</small></label>
  <div class="tog sm">${STATUSES()
    .map(
      ([v, t]) =>
        `<button type="button" data-st="${i}" data-v="${v}" class="${l.status === v ? 'on' : ''}">${t}</button>`,
    )
    .join('')}</div></div>`;

function listsHTML(lists) {
  const n = lists.filter((l) => l.on).reduce((total, l) => total + l.items.length, 0);
  return `<h2>${T('Importar de Google Maps', 'Import from Google Maps')}</h2>
    <p class="sub">${T('Elige qué listas importar y si son sitios pendientes o en los que ya has estado.', 'Choose which lists to import and whether they are places to visit or places you have been.')}</p>
    ${lists.map(listHTML).join('')}
    <p class="hint">${T('Google no incluye la ubicación en sus listas: buscaré cada sitio por su nombre cerca de ti. Los que no encuentre quedarán en la lista, sin ubicación.', 'Google does not include the location in its lists: I will look up each place by name near you. Those I cannot find stay in the list, without a location.')}</p>
    <div class="row" style="margin-top:16px"><button class="btn" id="gm-no">${T('Cancelar', 'Cancel')}</button><button class="btn main" id="gm-go"${n ? '' : ' disabled'}>${T('Importar', 'Import')} ${nPlaces(n)}</button></div>`;
}

function chooseLists(lists) {
  openSheet(listsHTML(lists), true);
  const s = $('#sheet');
  for (const b of s.querySelectorAll('[data-on]'))
    b.onchange = () => {
      lists[+b.dataset.on].on = b.checked;
      chooseLists(lists);
    };
  for (const b of s.querySelectorAll('[data-st]'))
    b.onclick = () => {
      lists[+b.dataset.st].status = b.dataset.v;
      chooseLists(lists);
    };
  $('#gm-no').onclick = closeSheet;
  $('#gm-go').onclick = () => runImport(lists.filter((l) => l.on));
}

async function importGoogle(files) {
  let lists;
  try {
    lists = await takeoutLists(files);
  } catch {
    return toast(T('No he podido leer ese archivo', 'Could not read that file'));
  }
  if (!lists.length)
    return toast(
      T('No encuentro listas de Google Maps en ese archivo', 'No Google Maps lists found in that file'),
      4000,
    );
  for (const l of lists) {
    l.on = true;
    l.status = /favorit|visitad|been|starred|destacad/i.test(l.name) ? 'been' : 'want';
  }
  chooseLists(lists);
}

/** The new places of the lists, and how many you already had. A list named like a type goes in that type. */
function newPlaces(lists) {
  const now = Date.now(),
    other = (D.cats.find((c) => c.id === 'otro') || D.cats.at(-1)).id,
    added = [];
  let dup = 0;
  for (const l of lists) {
    const type = D.cats.find((c) => normName(c.name) === normName(l.name));
    for (const it of l.items) {
      const p = {
        ...blankPlace(),
        id: uid(),
        name: it.name.slice(0, 120),
        cat: type?.id || other,
        status: l.status,
        gmaps: it.url,
        notes: it.note,
        address: it.address,
        lat: it.lat,
        lng: it.lng,
        created: now + added.length,
        _t: !type, // its type can be guessed from what is found
      };
      if (dupOf(p)) dup++;
      else added.push(p);
    }
  }
  return { added, dup };
}

// Only a result with the same name counts: searching by name near you is often wrong otherwise.
async function locatePlace(p, near) {
  try {
    const it = (await photon(p.name, near)).find((x) => sameName(x.name, p.name));
    if (!it) return;
    Object.assign(p, { lat: +it.lat.toFixed(6), lng: +it.lng.toFixed(6), city: it.city || '' });
    p.address ||= it.address;
    if (p._t && it.cat) p.cat = it.cat;
  } catch {
    // Offline or Photon is busy: the place stays without a location.
  }
}

// Looks up the ones without coordinates, one by one, near you (or the visible map).
async function locateAll(places) {
  const todo = places.filter((p) => p.lat == null),
    near = bias();
  openSheet(`<h2>${T('Importando…', 'Importing…')}</h2><p class="sub" id="gm-prog"></p>`);
  for (const [i, p] of todo.entries()) {
    const progress = $('#gm-prog');
    if (progress)
      progress.textContent = T(
        `Buscando ubicaciones: ${i + 1} de ${todo.length}…`,
        `Finding locations: ${i + 1} of ${todo.length}…`,
      );
    await locatePlace(p, near);
    await sleep(250);
  }
}

function showResult(added, dup) {
  const missing = added.filter((p) => p.lat == null).length;
  openSheet(`<h2>${T('Importación terminada', 'Import finished')}</h2>
    <p class="sub">${T('Añadidos', 'Added')} ${nPlaces(added.length)}${dup ? T(` (${dup} ya los tenías)`, ` (${dup} you already had)`) : ''}.</p>
    ${missing ? `<p>${T(`${missing} no tienen ubicación: salen en la lista y puedes buscarlos al editarlos.`, `${missing} have no location: they show in the list and you can find them when editing.`)}</p>` : ''}
    <p class="hint">${T('Revisa que las ubicaciones encontradas sean las buenas: la búsqueda por nombre a veces se equivoca.', 'Check that the locations found are right: searching by name is sometimes wrong.')}</p>
    <div class="row" style="margin-top:16px"><button class="btn main" id="gm-ok">${T('Ver la lista', 'See the list')}</button></div>`);
  $('#gm-ok').onclick = () => {
    closeSheet();
    U.sort = 'recent';
    setView('list');
    renderAll();
  };
}

async function runImport(lists) {
  const { added, dup } = newPlaces(lists);
  if (!added.length) {
    closeSheet();
    return toast(T('Ya tenías todos esos sitios', 'You already had all those places'));
  }
  await locateAll(added);
  for (const p of added) {
    delete p._t;
    D.places.push(p);
  }
  save();
  renderAll();
  fitAll();
  fillAreas();
  showResult(added, dup);
}

export function wireTakeoutFile() {
  $('#gmFile').onchange = (e) => {
    const files = [...e.target.files];
    e.target.value = ''; // so choosing the same file again works
    if (files.length) importGoogle(files);
  };
}
