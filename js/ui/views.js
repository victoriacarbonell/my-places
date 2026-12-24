import { $, col, esc } from '../core/dom.js';
import { filtered, ZONES } from '../core/filters.js';
import { openState } from '../core/hours.js';
import { EN, LOC, nPlaces, T } from '../core/i18n.js';
import { coverURL, PH, pics } from '../core/photos.js';
import { priceTxt, tagsOf } from '../core/places.js';
import { plan } from '../core/plans.js';
import { dd, fmtD, me } from '../core/position.js';
import { cat, D, emo, saveUI, U } from '../core/store.js';
import { backfill } from '../io/geo.js';
import { renderSoon } from './calendar.js';
import { renderCats } from './categories.js';
import { openDetail } from './detail.js';
import { evHTML, starsHTML } from './html.js';
import { locate } from './location.js';
import { fitAll, inShared, map, renderMap } from './map.js';

function renderZoneSel() {
  const z = {};
  ZONES.forEach(([k]) => (z[k] = new Set(D.places.map((p) => p[k]).filter(Boolean))));
  if (U.zone !== 'all') {
    const i = U.zone.indexOf(':');
    if (!z[U.zone.slice(0, i)]?.has(U.zone.slice(i + 1))) U.zone = 'all';
  }
  $('#zoneSel').innerHTML =
    `<option value="all">${T('Todas las zonas', 'All areas')}</option>` +
    ZONES.map(([k, t]) =>
      z[k].size
        ? `<optgroup label="${t}">${[...z[k]]
            .sort((a, b) => a.localeCompare(b, 'es'))
            .map((v) => {
              const val = k + ':' + v;
              return `<option value="${esc(val)}"${U.zone === val ? ' selected' : ''}>${esc(v)}</option>`;
            })
            .join('')}</optgroup>`
        : '',
    ).join('');
}
export const card = (p) => {
  const c = cat(p.cat),
    d = dd(p),
    where = p.city || p.region || p.country;
  return `<li><button class="card" data-id="${esc(p.id)}">${coverURL(p) ? `<img class="thumb" src="${esc(coverURL(p))}" alt="">` : `<span class="emo" data-tint="${col(c.color)}">${esc(emo(c))}</span>`}<span class="ct"><b>${esc(p.name)}</b><small>${esc(c.name)}${p.price ? ' · ' + priceTxt(p.price) : ''}${where ? ' · ' + esc(where) : ''}${d < Infinity ? ' · ' + fmtD(d) : ''}${((o) => (o ? ` · <span class="oh ${o.open ? 'on' : ''}">${o.open ? T('Abierto', 'Open') : T('Cerrado', 'Closed')}</span>` : ''))(openState(p))}</small>${evHTML(p)}${p.notes ? `<em>${esc(p.notes)}</em>` : ''}${
    tagsOf(p).length
      ? `<span class="ctags">${tagsOf(p)
          .slice(0, 4)
          .map((t) => `<i>${esc(t)}</i>`)
          .join('')}</span>`
      : ''
  }</span><span class="rt">${starsHTML(p.rating)}<span class="st ${p.status === 'been' ? 'been' : ''}">${p.status === 'been' ? T('Ya fui', 'Been') : T('Pendiente', 'To visit')}</span></span></button></li>`;
};
export function renderList() {
  const a = filtered();
  $('#count').textContent = nPlaces(a.length);
  // "Por ciudad" / "Por tipo" / "Por persona" group the list under headings.
  const key =
    U.sort === 'city'
      ? (p) => p.city || T('Sin ciudad', 'No city')
      : U.sort === 'cat'
        ? (p) => cat(p.cat).name
        : U.sort === 'who'
          ? (p) => p.who || T('Sin recomendación', 'Not recommended')
          : null;
  let html = '';
  if (key) {
    const g = new Map();
    a.forEach((p) => {
      const k = key(p);
      g.has(k) ? g.get(k).push(p) : g.set(k, [p]);
    });
    [...g.keys()]
      .sort((x, y) => x.localeCompare(y, 'es'))
      .forEach((k) => {
        html +=
          `<li class="grp">${esc(k)} <small>${g.get(k).length}</small></li>` + g.get(k).map(card).join('');
      });
  } else html = a.map(card).join('');
  $('#cards').innerHTML = a.length
    ? html
    : D.places.length
      ? T(
          '<li class="empty"><h3>Nada por aquí</h3>Prueba a quitar algún filtro.</li>',
          '<li class="empty"><h3>Nothing here</h3>Try removing a filter.</li>',
        )
      : T(
          '<li class="empty"><h3>Tu primera lista empieza aquí</h3>Toca <b>+</b> y pega el enlace de Google Maps de un sitio que te hayan recomendado.</li>',
          '<li class="empty"><h3>Your first list starts here</h3>Tap <b>+</b> and paste the Google Maps link of a place someone recommended to you.</li>',
        );
  renderAlbum();
}
// Album: the photos of the places that pass the filters, newest visit first, grouped by month.
const when = (p) => (p.visited && Date.parse(p.visited)) || p.created || 0;
export const fmtDay = (d) => {
  const [y, m, n] = d.split('-').map(Number);
  return new Date(y, m - 1, n).toLocaleDateString(LOC, { day: 'numeric', month: 'long', year: 'numeric' });
};
function renderAlbum() {
  const a = filtered()
      .filter((p) => pics(p).length)
      .sort((x, y) => when(y) - when(x)),
    n = a.reduce((t, p) => t + pics(p).length, 0);
  $('#acount').textContent = n + (EN ? (n === 1 ? ' photo' : ' photos') : n === 1 ? ' foto' : ' fotos');
  let html = '',
    last = '';
  for (const p of a) {
    const t = when(p),
      m = t
        ? new Date(t).toLocaleDateString(LOC, { month: 'long', year: 'numeric' })
        : T('Sin fecha', 'No date');
    if (m !== last) {
      last = m;
      html += `<li class="grp">${esc(m[0].toUpperCase() + m.slice(1))}</li>`;
    }
    html += pics(p)
      .map(
        (k, i) =>
          `<li><button class="ph" data-id="${esc(p.id)}"><img src="${esc(PH.get(k))}" alt="${esc(p.name)}" loading="lazy">${i ? '' : `<span>${esc(p.name)}</span>`}</button></li>`,
      )
      .join('');
  }
  $('#album').innerHTML =
    html ||
    (PH.size
      ? T(
          '<li class="empty"><h3>Ninguna foto por aquí</h3>Prueba a quitar algún filtro.</li>',
          '<li class="empty"><h3>No photos here</h3>Try removing a filter.</li>',
        )
      : T(
          '<li class="empty"><h3>Tu álbum está vacío</h3>Cuando vayas a un sitio, edítalo y añade una foto: aparecerá aquí, ordenada por la fecha de tu visita.</li>',
          '<li class="empty"><h3>Your album is empty</h3>When you visit a place, edit it and add a photo: it will show up here, sorted by the date of your visit.</li>',
        ));
}
export function syncControls() {
  $('#q').value = U.q;
  $('#statusSel').value = U.status;
  $('#sortSel').value = U.sort;
  document
    .querySelectorAll('.seg button')
    .forEach((b) => b.classList.toggle('on', b.dataset.view === U.view));
  $('#listView').hidden = U.view !== 'list';
  $('#albumView').hidden = U.view !== 'album';
  $('#locBtn').hidden = $('#nearBtn').hidden = U.view !== 'map' || !!(U.plan && plan(U.plan)) || inShared();
  renderSoon();
}
export function renderAll() {
  renderCats();
  renderZoneSel();
  renderMap();
  renderList();
  syncControls();
  saveUI();
}
// Sidebar (wide screens only): open by default, can be folded away.
export function applySide() {
  document.body.classList.toggle('side-off', U.side === 'off');
  setTimeout(() => map.invalidateSize(), 0);
}
/** Shows the map, the list or the album. */
export function setView(view) {
  U.view = ['map', 'list', 'album'].includes(view) ? view : 'map';
  syncControls();
  saveUI();
  if (U.view === 'map') setTimeout(() => map.invalidateSize(), 0);
}

/** The toolbar (zone, search, status, sort, view) and opening a place from the list or album. */
export function wireToolbar() {
  $('#zoneSel').onchange = (e) => {
    U.zone = e.target.value;
    renderAll();
    if (U.view === 'map') fitAll();
  };
  $('#q').oninput = (e) => {
    U.q = e.target.value;
    renderMap();
    renderList();
    saveUI();
  };
  $('#statusSel').onchange = (e) => {
    U.status = e.target.value;
    renderAll();
  };
  $('#sortSel').onchange = (e) => {
    U.sort = e.target.value;
    if (U.sort === 'near' && !me) locate(renderAll);
    renderAll();
  };
  $('#cards').onclick = $('#album').onclick = (e) => {
    const b = e.target.closest('[data-id]');
    if (b) openDetail(b.dataset.id);
  };
  for (const b of document.querySelectorAll('.seg button')) b.onclick = () => setView(b.dataset.view);
}

/** Fills in the areas of older places in the background, then draws again what changed. */
export const fillAreas = () => backfill().then((n) => n && renderAll());
