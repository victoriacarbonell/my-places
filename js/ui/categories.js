/*
 * Place types and filters. The list of types is shown as a sidebar on wide screens and in the
 * filters sheet on phones, which also has the other filters (tags, price, rating).
 */
import { $, col, esc, toast, uid } from '../core/dom.js';
import { filtered, moreFilters } from '../core/filters.js';
import { nPlaces, T } from '../core/i18n.js';
import { toggleIn } from '../core/lists.js';
import { allTags, PRICES, sameTag } from '../core/places.js';
import { cat, D, emo, nextColor, save, saveUI, U } from '../core/store.js';
import { emojiGrid, wireEmoji } from './emoji.js';
import { chip } from './html.js';
import { fitAll } from './map.js';
import { closeSheet, openSheet } from './sheet.js';
import { applySide, renderAll } from './views.js';

function catListHTML() {
  const n = (id) => D.places.filter((p) => id === 'all' || p.cat === id).length;
  return [{ id: 'all', name: T('Todos los tipos', 'All types'), emoji: '✨', color: '#888' }, ...D.cats]
    .map((c) => {
      const k = n(c.id);
      return `<li><button data-cat="${esc(c.id)}" class="${catOn(c.id) ? 'on' : ''}${k || c.id === 'all' ? '' : ' zero'}" aria-pressed="${catOn(c.id)}" style="--c:${col(c.color)}"><span class="e">${esc(emo(c))}</span>${esc(c.name)}<small>${k}</small></button></li>`;
    })
    .join('');
}
// "Todos los tipos" clears the selection; any other type is toggled, so several can be combined.
const catOn = (id) => (id === 'all' ? !U.cats.length : U.cats.includes(id));
function toggleCat(id) {
  if (id === 'all') U.cats = [];
  else toggleIn(U.cats, id);
  renderAll();
  if (U.view === 'map') fitAll();
}
// Short label of the current selection, for the filter button.
function catLabel() {
  const chosen = U.cats.map(cat);
  if (!chosen.length) return T('Todos los tipos', 'All types');
  if (chosen.length === 1) return emo(chosen[0]) + ' ' + chosen[0].name;
  return chosen.map(emo).join('') + ' ' + chosen.length + T(' tipos', ' types');
}
const addTile = `<li><button class="addcat" data-add="1"><span class="e">＋</span>${T('Nuevo tipo', 'New type')}</button></li>`;
// Creates a category (kept before "Otros") or returns the existing one with that name.
export function addCat(name, emoji) {
  const ex = D.cats.find((c) => c.name.toLowerCase() === name.toLowerCase());
  if (ex) return ex;
  const c = { id: uid(), name, color: nextColor(), emoji: emoji || '📍' };
  const o = D.cats.findIndex((x) => x.id === 'otro');
  D.cats.splice(o > -1 ? o : D.cats.length, 0, c);
  save();
  renderAll();
  return c;
}
export function renderCats() {
  U.cats = U.cats.filter((id) => D.cats.some((c) => c.id === id));
  const tags = allTags();
  U.tags = U.tags.filter((t) => tags.some((x) => sameTag(x, t)));
  const k = moreFilters();
  $('#sideList').innerHTML =
    catListHTML() +
    addTile +
    `<li><button class="morefil${k ? ' on' : ''}" data-more="1"><span class="e">⚙️</span>${T('Etiquetas, precio y nota', 'Tags, price and rating')}${k ? `<small>${k}</small>` : ''}</button></li>`;
  const b = $('#catBtn');
  b.innerHTML = `<span>${esc(catLabel())}${k ? ` <b>+${k}</b>` : ''}</span>`;
  b.classList.toggle('on', U.cats.length > 0 || k > 0);
  $('#sideOpen').textContent = (U.cats.length ? catLabel() : T('Tipos', 'Types')) + ' »';
}

const tagOn = (t) => U.tags.some((x) => sameTag(x, t));
const RATINGS = [
  [0, T('Cualquiera', 'Any')],
  [3, '3★ +'],
  [4, '4★ +'],
  [5, '5★'],
];

const newTypeHTML = () => `<div id="c-box" hidden>
    <p class="hint" style="margin:14px 0 6px">${T('Toca el emoji para cambiarlo.', 'Tap the emoji to change it.')}</p>
    <div class="row erow" style="margin-top:0">
      <button type="button" class="ebtn" id="c-emo" data-v="📍" aria-label="${T('Elegir emoji', 'Choose emoji')}">📍</button>
      <input id="c-name" placeholder="${T('Nombre del tipo nuevo', 'Name of the new type')}" autocomplete="off">
      <button type="button" class="btn main" id="c-make" style="flex:none">${T('Crear', 'Create')}</button>
      <button type="button" class="x" id="c-cancel" aria-label="${T('Cancelar', 'Cancel')}">×</button>
    </div>
  </div>`;

function tagsHTML(tags) {
  const head = `<h3 id="c-more">${T('Etiquetas', 'Tags')} <small>${T('salen los sitios que tienen todas las que marques', 'shows the places that have all the ones you pick')}</small></h3>`;
  if (!tags.length)
    return `${head}<p class="hint" style="margin:0">${T('Aún no has puesto etiquetas. Añádelas al editar un sitio (terraza, admite perros…).', 'You have not added tags yet. Add them when editing a place (terrace, dog friendly…).')}</p>`;
  return `${head}<div class="chips" id="c-tags">${tags.map((t) => chip(tagOn(t), `data-t="${esc(t)}"`, esc(t))).join('')}</div>`;
}

const priceAndRatingHTML = () => `<h3>${T('Precio', 'Price')}</h3>
  <div class="chips" id="c-price">${PRICES.map((t, i) => chip(U.prices.includes(i + 1), `data-p="${i + 1}"`, t)).join('')}</div>
  <h3>${T('Tu nota', 'Your rating')}</h3>
  <div class="tog" id="c-rate">${RATINGS.map(([v, t]) => `<button type="button" data-r="${v}" class="${U.minRate === v ? 'on' : ''}">${t}</button>`).join('')}</div>`;

const filtersHTML = () => `<h2>${T('Filtros', 'Filters')}</h2>
  <h3 style="margin-top:8px">${T('Tipos', 'Types')}</h3>
  <p class="sub">${T('Elige qué tipos de sitios quieres ver. Puedes marcar varios.', 'Choose which types of places to see. You can pick several.')}</p>
  <ul class="clist">${catListHTML()}${addTile}</ul>
  ${newTypeHTML()}
  ${emojiGrid()}
  ${tagsHTML(allTags())}
  ${priceAndRatingHTML()}
  <div class="row" style="margin-top:16px"><button type="button" class="btn" id="c-clear">${T('Quitar filtros', 'Clear filters')}</button><button type="button" class="btn main" id="c-done"></button></div>`;

const press = (b, on) => {
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', on);
};
// The sheet stays open while choosing; the button shows how many places the selection gives.
function markFilters(s) {
  s.querySelectorAll('.clist [data-cat]').forEach((b) => press(b, catOn(b.dataset.cat)));
  s.querySelectorAll('#c-tags [data-t]').forEach((b) => press(b, tagOn(b.dataset.t)));
  s.querySelectorAll('#c-price [data-p]').forEach((b) => press(b, U.prices.includes(+b.dataset.p)));
  s.querySelectorAll('#c-rate [data-r]').forEach((b) => b.classList.toggle('on', +b.dataset.r === U.minRate));
  $('#c-clear').hidden = !U.cats.length && !moreFilters();
  $('#c-done').textContent = T('Ver ', 'Show ') + nPlaces(filtered().length);
}

/** Calls `handle(button)` for clicks on the buttons inside `box` that have `attr`. */
const onPick = (box, attr, handle) => {
  if (!box) return;
  box.onclick = (e) => {
    const b = e.target.closest(`[${attr}]`);
    if (b) handle(b);
  };
};

function wireFilters(s) {
  const changed = () => {
    renderAll();
    if (U.view === 'map') fitAll();
    markFilters(s);
  };
  onPick($('#c-tags'), 'data-t', (b) => {
    toggleIn(U.tags, b.dataset.t, sameTag);
    changed();
  });
  onPick($('#c-price'), 'data-p', (b) => {
    toggleIn(U.prices, +b.dataset.p);
    changed();
  });
  onPick($('#c-rate'), 'data-r', (b) => {
    U.minRate = +b.dataset.r;
    changed();
  });
  $('#c-clear').onclick = () => {
    Object.assign(U, { cats: [], tags: [], prices: [], minRate: 0 });
    changed();
  };
  $('#c-done').onclick = closeSheet;
}

/** The "new type" box: opened from the "+" tile of the list. Returns the function that opens it. */
function wireNewType(s) {
  const tile = s.querySelector('.clist [data-add]').parentElement,
    box = $('#c-box'),
    name = $('#c-name');
  const open = () => {
    tile.hidden = true;
    box.hidden = false;
    requestAnimationFrame(() => box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };
  $('#c-cancel').onclick = () => {
    box.hidden = true;
    s.querySelector('.egrid').hidden = true;
    tile.hidden = false;
    name.value = '';
  };
  const make = () => {
    const v = name.value.trim();
    if (!v) return name.focus();
    const c = addCat(v, $('#c-emo').dataset.v);
    toast(T('Tipo “' + c.name + '” creado', 'Type “' + c.name + '” created'));
    openCats();
  };
  $('#c-make').onclick = make;
  name.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    make();
  });
  return open;
}

/** The filters sheet. `adding`: true opens the "new type" box; 'more' scrolls to the other filters. */
function openCats(adding) {
  openSheet(filtersHTML());
  const s = $('#sheet');
  wireEmoji(s);
  wireFilters(s);
  const openNewType = wireNewType(s);
  s.querySelector('.clist').onclick = (e) => {
    if (e.target.closest('[data-add]')) return openNewType();
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    toggleCat(b.dataset.cat);
    markFilters(s);
  };
  markFilters(s);
  if (adding === true) openNewType();
  else if (adding === 'more') requestAnimationFrame(() => $('#c-more').scrollIntoView({ block: 'start' }));
}

/** The types sidebar: choosing types, adding one, and folding the bar away. */
export function wireSidebar() {
  $('#sideList').onclick = (e) => {
    if (e.target.closest('[data-add]')) openCats(true);
    else if (e.target.closest('[data-more]')) openCats('more');
    else {
      const b = e.target.closest('[data-cat]');
      if (b) toggleCat(b.dataset.cat);
    }
  };
  $('#catBtn').onclick = () => openCats(); // not openCats directly: the click event would count as "adding"
  const fold = (side) => () => {
    U.side = side;
    saveUI();
    applySide();
  };
  $('#sideClose').onclick = fold('off');
  $('#sideOpen').onclick = fold('on');
}
