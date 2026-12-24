/** A place's detail sheet: photos, everything saved about it, and what can be done with it. */

/** The place on Google Maps: its own link if it has one, else a search for it. */
import { $, col, esc, okUrl, toast, today } from '../core/dom.js';
import { openState } from '../core/hours.js';
import { T } from '../core/i18n.js';
import { coverURL, gcPhotos, PH, pics } from '../core/photos.js';
import { evState, priceTxt, tagsOf } from '../core/places.js';
import { dd, fmtD } from '../core/position.js';
import { cat, D, emo, save, U } from '../core/store.js';
import { nomNear } from '../io/geo.js';
import { icsPlace } from './calendar.js';
import { editPlace } from './form.js';
import { evHTML, hero } from './html.js';
import { openPlanPick } from './plans.js';
import { openSPick } from './shared-add.js';
import { closeSheet, confirmTap, openSheet } from './sheet.js';
import { fmtDay, renderAll, renderList, setView } from './views.js';
import { sb, session } from '../cloud/client.js';

export function gmapsUrl(p) {
  if (p.gmaps) return okUrl(p.gmaps);
  const q = [p.name, p.address, p.city].filter(Boolean).join(', ');
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q || p.lat + ',' + p.lng);
}

function sourceLabel(url) {
  if (/tiktok\./i.test(url)) return T('Ver el TikTok donde lo descubrí', 'See the TikTok where I found it');
  if (/instagram\./i.test(url)) return T('Ver el reel donde lo descubrí', 'See the reel where I found it');
  if (/youtu/i.test(url)) return T('Ver el vídeo donde lo descubrí', 'See the video where I found it');
  return T('Ver dónde lo descubrí', 'See where I found it');
}

function photosHTML(p) {
  const keys = pics(p);
  if (keys.length < 2) return hero(cat(p.cat), coverURL(p));
  const imgs = keys.map((k) => `<img src="${esc(PH.get(k))}" alt="" loading="lazy">`).join('');
  return `<div class="hero gal">${imgs}</div><p class="galn">${keys.length} ${T('fotos · desliza para verlas', 'photos · swipe to see them')}</p>`;
}

function headHTML(p) {
  const c = cat(p.cat),
    d = dd(p);
  const where =
    [p.address, p.city, p.country].filter(Boolean).join(' · ') || T('Sin dirección', 'No address');
  const away = d < Infinity ? T(' · a ', ' · ') + fmtD(d) + T('', ' away') : '';
  return `<span class="badge" data-tint="${col(c.color)}">${esc(emo(c))} ${esc(c.name)}</span>
    <h2>${esc(p.name)}</h2>
    <p class="sub">${esc(where)}${away}</p>
    ${evHTML(p, true)}`;
}

function tagsHTML(p) {
  if (!p.price && !tagsOf(p).length) return '';
  const price = p.price
    ? `<span class="chip pr" title="${T('Precio', 'Price')}">${priceTxt(p.price)}</span>`
    : '';
  const tag = (t) =>
    `<button class="chip" data-tag="${esc(t)}" title="${T('Ver los sitios con esta etiqueta', 'See the places with this tag')}">${esc(t)}</button>`;
  return `<div class="chips dtags">${price}${tagsOf(p).map(tag).join('')}</div>`;
}

function hoursHTML(p) {
  if (!p.hours) return '';
  const now = openState(p);
  const summary = now
    ? `<span class="oh ${now.open ? 'on' : ''}">${esc(now.text)}</span>`
    : T('🕒 Horario', '🕒 Opening hours');
  return `<details class="hours"><summary>${summary}</summary><p>${esc(p.hours).replace(/;\s*/g, '<br>')}</p><small>${T('Según OpenStreetMap. Puede no estar al día: si importa, confírmalo en Google Maps.', 'From OpenStreetMap. It may be out of date: if it matters, check Google Maps.')}</small></details>`;
}

const toggle = (id, attr, options, current) =>
  `<div class="tog" id="${id}">${options.map(([v, t]) => `<button data-${attr}="${v}" class="${current === v ? 'on' : ''}">${t}</button>`).join('')}</div>`;

function ratingHTML(p) {
  const stars = [1, 2, 3, 4, 5]
    .map(
      (i) =>
        `<button data-r="${i}" class="${i <= (p.rating || 0) ? 'f' : ''}" aria-label="${i} ${T('estrellas', 'stars')}">★</button>`,
    )
    .join('');
  const status = [
    ['want', T('Pendiente', 'To visit')],
    ['been', T('Ya he ido', 'Been there')],
  ];
  return `<div class="rate" data-id="${esc(p.id)}">${stars}</div>${toggle('d-status', 'status', status, p.status)}`;
}

// Been there: when, and whether you would go back.
function diaryHTML(p) {
  if (p.status !== 'been') return '';
  const when = p.visited
    ? T('📅 Fuiste el ', '📅 You went on ') + esc(fmtDay(p.visited))
    : T('📅 Sin fecha de visita', '📅 No visit date');
  const again = [
    ['yes', T('👍 Sí', '👍 Yes')],
    ['no', '👎 No'],
  ]
    .map(([v, t]) => `<button data-again="${v}" class="${p.again === v ? 'on' : ''}">${t}</button>`)
    .join('');
  return `<div class="diary"><span>${when}</span><div class="tog sm" id="d-again"><span>${T('¿Repetirías?', 'Would you go back?')}</span>${again}</div></div>`;
}

function notesHTML(p) {
  const who = p.who
    ? `<button class="who" id="d-who">${T('👤 Te lo recomendó', '👤 Recommended by')} <b>${esc(p.who)}</b><small>${T('Ver sus sitios', 'See their places')}</small></button>`
    : '';
  const dishes = p.dishes
    ? `<div class="notes dish"><b>${T('🍴 Qué pedir', '🍴 What to order')}</b>\n${esc(p.dishes)}</div>`
    : '';
  return who + dishes + (p.notes ? `<div class="notes">${esc(p.notes)}</div>` : '');
}

function linksHTML(p) {
  const web = okUrl(p.web),
    src = okUrl(p.source),
    dir = p.lat != null ? `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}` : '';
  return `<div class="acts">
    <a class="${web ? '' : 'off'}" href="${esc(web || '#')}" target="_blank" rel="noopener">Web</a>
    <a href="${esc(gmapsUrl(p))}" target="_blank" rel="noopener">Google Maps</a>
    <a class="main ${dir ? '' : 'off'}" href="${esc(dir || '#')}" target="_blank" rel="noopener">${T('Cómo llegar', 'Directions')}</a>
    ${src ? `<a class="wide" href="${esc(src)}" target="_blank" rel="noopener">${esc(sourceLabel(src))}</a>` : ''}
  </div>`;
}

function buttonsHTML(p) {
  const n = D.plans.filter((l) => l.items.includes(p.id)).length;
  const plans = n
    ? T(`En ${n} ${n === 1 ? 'plan' : 'planes'} · cambiar`, `In ${n} ${n === 1 ? 'plan' : 'plans'} · change`)
    : T('Añadir a un plan', 'Add to a plan');
  const calendar = (p.starts || p.ends) && !evState(p)?.ended;
  return `${calendar ? `<button class="btn wide" id="d-cal">📅 ${T('Añadir al calendario, con aviso', 'Add to calendar, with a reminder')}</button>` : ''}
    ${sb && session ? `<button class="btn wide" id="d-slist">👯 ${T('Añadir a una lista compartida', 'Add to a shared list')}</button>` : ''}
    <button class="btn wide" id="d-plan">🗓️ ${plans}</button>
    <div class="row"><button class="btn" data-act="edit">${T('Editar', 'Edit')}</button><button class="btn danger" data-act="del">${T('Borrar', 'Delete')}</button></div>`;
}

const detailHTML = (p) =>
  [photosHTML, headHTML, tagsHTML, hoursHTML, ratingHTML, diaryHTML, notesHTML, linksHTML, buttonsHTML]
    .map((part) => part(p))
    .join('\n');

// Places saved before hours were stored: look them up once, in the background.
function lookUpHours(p) {
  if (p.hours || p._h || p.lat == null || !p.name) return;
  p._h = 1;
  nomNear(p.name, p.lat, p.lng)
    .then((r) => {
      const hours = r?.extratags?.opening_hours;
      if (!hours || p.hours) return save();
      p.hours = hours;
      save();
      renderList();
      const s = $('#sheet');
      if (s.classList.contains('on') && s.dataset.pid === p.id) openDetail(p.id);
    })
    .catch(() => {
      // Offline or OpenStreetMap is busy: _h is not saved, so it is tried again another time.
    });
}

/** Changes the place, saves and draws its sheet again. */
const change = (p, edit, everywhere = true) => {
  edit();
  save();
  if (everywhere) renderAll();
  openDetail(p.id);
};

/** Shows the list with only the places that pass `filter`. */
function listOnly(filter) {
  filter();
  closeSheet();
  setView('list');
  renderAll();
}

function wireChoices(s, p) {
  for (const b of s.querySelectorAll('.rate button'))
    b.onclick = () => change(p, () => (p.rating = p.rating === +b.dataset.r ? 0 : +b.dataset.r));
  for (const b of s.querySelectorAll('#d-status button'))
    b.onclick = () =>
      change(p, () => {
        p.status = b.dataset.status;
        if (p.status === 'been' && !p.visited) p.visited = today();
      });
  for (const b of s.querySelectorAll('#d-again button'))
    b.onclick = () => change(p, () => (p.again = p.again === b.dataset.again ? '' : b.dataset.again), false);
  for (const b of s.querySelectorAll('[data-tag]'))
    b.onclick = () => listOnly(() => (U.tags = [b.dataset.tag]));
  const who = $('#d-who');
  if (who)
    who.onclick = () =>
      listOnly(() => {
        U.q = p.who;
        U.sort = 'who';
      });
}

function deletePlace(p, button) {
  if (!confirmTap('del')) {
    button.textContent = T('Toca otra vez para borrar', 'Tap again to delete');
    return;
  }
  D.places = D.places.filter((x) => x.id !== p.id);
  for (const l of D.plans) if (l.items.includes(p.id)) l.items = l.items.filter((x) => x !== p.id);
  save();
  gcPhotos();
  closeSheet();
  renderAll();
  toast(T('Sitio borrado', 'Place deleted'));
}

function wireButtons(s, p) {
  $('#d-plan').onclick = () => openPlanPick(p.id);
  const calendar = $('#d-cal');
  if (calendar) calendar.onclick = () => icsPlace(p);
  const shared = $('#d-slist');
  if (shared) shared.onclick = () => openSPick(p.id);
  s.querySelector('[data-act=edit]').onclick = () => editPlace(p);
  s.querySelector('[data-act=del]').onclick = (e) => deletePlace(p, e.currentTarget);
}

export function openDetail(id) {
  const p = D.places.find((x) => x.id === id);
  if (!p) return;
  openSheet(detailHTML(p));
  const s = $('#sheet');
  s.dataset.pid = id;
  lookUpHours(p);
  wireChoices(s, p);
  wireButtons(s, p);
}
