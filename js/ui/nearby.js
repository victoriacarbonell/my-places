/**
 * "Pendientes cerca": places to visit around you, open ones first. Respects the type filter
 * (e.g. only cafés) but ignores the rest: the question is "what can I visit now?".
 */
import { $ } from '../core/dom.js';
import { openState } from '../core/hours.js';
import { EN, T } from '../core/i18n.js';
import { dd, me } from '../core/position.js';
import { D, U } from '../core/store.js';
import { openDetail } from './detail.js';
import { locate } from './location.js';
import { openSheet } from './sheet.js';
import { card } from './views.js';

const NEAR_KM = 2;

/** Places to visit with a location, nearest first: all, those within 2 km, and those open now. */
function nearby() {
  const all = D.places
    .filter((p) => p.status === 'want' && p.lat != null && (!U.cats.length || U.cats.includes(p.cat)))
    .sort((a, b) => dd(a) - dd(b));
  const close = all.filter((p) => dd(p) <= NEAR_KM);
  return { all, close, open: close.filter((p) => openState(p)?.open) };
}

function summaryEN({ all, close, open }) {
  const types = U.cats.length;
  let text;
  if (!all.length) text = 'You have no places to visit' + (types ? ' of these types.' : '.');
  else if (close.length)
    text = `${close.length} ${close.length === 1 ? 'place' : 'places'} to visit within 2 km.`;
  else text = 'Nothing to visit within 2 km. These are the closest.';
  if (open.length) text += ` ${open.length} ${open.length === 1 ? 'is' : 'are'} open now.`;
  return text + (types ? ' Only the types you have selected.' : '');
}

function summaryES({ all, close, open }) {
  const types = U.cats.length;
  let text;
  if (!all.length) text = 'No tienes sitios pendientes' + (types ? ' de estos tipos.' : '.');
  else if (close.length)
    text = `${close.length} ${close.length === 1 ? 'sitio pendiente' : 'sitios pendientes'} a menos de 2 km.`;
  else text = 'Nada pendiente a menos de 2 km. Estos son los más cercanos.';
  if (open.length) text += ` ${open.length} ${open.length === 1 ? 'está abierto' : 'están abiertos'} ahora.`;
  return text + (types ? ' Solo de los tipos que tienes elegidos.' : '');
}

export function openNear() {
  if (!me) return locate(openNear);
  const found = nearby();
  const shown = found.close.length ? found.close.slice(0, 20) : found.all.slice(0, 5);
  // "Sorpréndeme" picks among the open ones, else the close ones, else the five closest.
  const pool = [found.open, found.close, found.all.slice(0, 5)].find((list) => list.length);
  openSheet(`<h2>${T('Pendientes cerca', 'To visit nearby')}</h2>
    <p class="sub">${EN ? summaryEN(found) : summaryES(found)}</p>
    ${found.all.length ? `<div class="row"><button class="btn main" id="n-rand">${T('🎲 Sorpréndeme', '🎲 Surprise me')}</button></div>` : ''}
    <ul id="n-list" class="cards">${shown.map(card).join('')}</ul>`);
  $('#n-list').onclick = (e) => {
    const b = e.target.closest('[data-id]');
    if (b) openDetail(b.dataset.id);
  };
  const surprise = $('#n-rand');
  if (surprise) surprise.onclick = () => openDetail(pool[Math.floor(Math.random() * pool.length)].id);
}
