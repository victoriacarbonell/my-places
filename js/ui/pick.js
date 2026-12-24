/** The "¿Dónde vamos hoy?" screens: choosing what you fancy, and the place picked. */
import { $, col, esc } from '../core/dom.js';
import { openState } from '../core/hours.js';
import { nPlaces, T } from '../core/i18n.js';
import { toggleIn } from '../core/lists.js';
import { coverURL } from '../core/photos.js';
import { PICK0, pickFrom, pickPool } from '../core/pick.js';
import { allTags, priceTxt, sameTag, tagsOf } from '../core/places.js';
import { dd, fmtD, me } from '../core/position.js';
import { cat, D, emo, saveUI, U } from '../core/store.js';
import { openDetail } from './detail.js';
import { chip, evHTML, hero } from './html.js';
import { locate } from './location.js';
import { onLink, openSheet } from './sheet.js';

const seen = [];

const KINDS = [
  ['want', T('Pendientes', 'To visit')],
  ['fav', T('Favoritos', 'Favourites')],
  ['any', T('Cualquiera', 'Any')],
];
const DISTANCES = [
  [0, T('Da igual', 'Any')],
  [1.5, T('A pie', 'On foot')],
  [5, '< 5 km'],
  [20, '< 20 km'],
];
const PRICES = [0, 1, 2, 3].map((v) => [v, v ? priceTxt(v) : T('Da igual', 'Any')]);

const toggle = (id, options, current) =>
  `<div class="tog" id="${id}">${options.map(([v, t]) => `<button type="button" data-v="${v}" class="${current === v ? 'on' : ''}">${t}</button>`).join('')}</div>`;

/** U.pick, with what no longer exists (deleted types and tags) or cannot be used (no location) dropped. */
function choices() {
  const o = (U.pick = { ...PICK0(), ...U.pick }),
    tags = allTags();
  o.cats = o.cats.filter((id) => D.cats.some((c) => c.id === id));
  o.tags = o.tags.filter((t) => tags.some((x) => sameTag(x, t)));
  if (o.dist && !me) o.dist = 0;
  return o;
}

function typesHTML(o) {
  const used = D.cats.filter((c) => D.places.some((p) => p.cat === c.id));
  if (used.length < 2) return '';
  const all = chip(!o.cats.length, 'data-c=""', T('Todos', 'All'));
  const types = used.map((c) =>
    chip(o.cats.includes(c.id), `data-c="${esc(c.id)}"`, esc(emo(c) + ' ' + c.name)),
  );
  return `<h3>${T('Tipo', 'Type')}</h3><div class="chips" id="pk-cats">${all}${types.join('')}</div>`;
}

function tagsHTML(o) {
  const tags = allTags().slice(0, 24);
  if (!tags.length) return '';
  const chips = tags.map((t) =>
    chip(
      o.tags.some((x) => sameTag(x, t)),
      `data-t="${esc(t)}"`,
      esc(t),
    ),
  );
  return `<h3>${T('Que tenga', 'With')}</h3><div class="chips" id="pk-tags">${chips.join('')}</div>`;
}

function choicesHTML(o) {
  const n = pickPool(o).length;
  return `<div id="pk-sheet"><h2>${T('¿Dónde vamos hoy?', 'Where shall we go today?')}</h2>
    <p class="sub">${T('Dime qué te apetece y elijo yo.', 'Tell me what you fancy and I will choose.')}</p>
    ${toggle('pk-what', KINDS, o.what)}
    ${o.what === 'fav' ? `<p class="hint">${T('Sitios en los que ya has estado y a los que repetirías, o con 4 estrellas o más.', 'Places you have been to and would go back to, or rated 4 stars or more.')}</p>` : ''}
    ${typesHTML(o)}
    <h3>${T('Distancia', 'Distance')}</h3>${toggle('pk-dist', DISTANCES, o.dist)}
    <h3>${T('Precio máximo', 'Maximum price')}</h3>${toggle('pk-price', PRICES, o.price)}
    ${tagsHTML(o)}
    <div class="checks" style="margin-top:14px"><label><input type="checkbox" id="pk-open"${o.open ? ' checked' : ''}> ${T('Descartar los que estén cerrados ahora', 'Skip the ones that are closed now')}</label></div>
    <p class="hint">${T('Los sitios sin precio o sin horario también cuentan.', 'Places with no price or no opening hours also count.')}</p>
    <div class="row" style="margin-top:12px"><button type="button" class="btn main" id="pk-go"${n ? '' : ' disabled'}>🎲 ${n ? T('Elegir entre ', 'Choose from ') + nPlaces(n) : T('Ningún sitio encaja', 'Nothing fits')}</button></div></div>`;
}

/** Calls `choose(button)` for the buttons inside `q` that have `attr`, then draws the choices again. */
function onChoose(q, attr, choose) {
  for (const b of $('#sheet').querySelectorAll(`${q} [${attr}]`))
    b.onclick = () => {
      if (choose(b) === false) return;
      saveUI();
      seen.length = 0;
      openPick();
    };
}

function wireChoices(o) {
  onChoose('#pk-what', 'data-v', (b) => (o.what = b.dataset.v));
  onChoose('#pk-cats', 'data-c', (b) => {
    if (b.dataset.c) toggleIn(o.cats, b.dataset.c);
    else o.cats = [];
  });
  onChoose('#pk-dist', 'data-v', (b) => {
    const km = +b.dataset.v;
    if (km && !me) {
      locate(() => {
        o.dist = km;
        saveUI();
        openPick();
      });
      return false; // wait for the location
    }
    o.dist = km;
  });
  onChoose('#pk-price', 'data-v', (b) => (o.price = +b.dataset.v));
  onChoose('#pk-tags', 'data-t', (b) => toggleIn(o.tags, b.dataset.t, sameTag));
  $('#pk-open').onchange = (e) => {
    o.open = e.target.checked;
    saveUI();
    seen.length = 0;
    openPick();
  };
  $('#pk-go').onclick = pickOne;
}

export function openPick() {
  const o = choices();
  openSheet(choicesHTML(o), true);
  wireChoices(o);
}

function pickedHTML(p, poolSize) {
  const c = cat(p.cat),
    d = dd(p),
    hours = openState(p),
    dir = p.lat != null ? `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}` : '';
  const facts = [
    p.city,
    d < Infinity ? T('a ', '') + fmtD(d) + T('', ' away') : '',
    priceTxt(p.price),
  ].filter(Boolean);
  const open = hours ? ` · <span class="oh ${hours.open ? 'on' : ''}">${esc(hours.text)}</span>` : '';
  const tags = tagsOf(p).map((t) => `<span class="chip">${esc(t)}</span>`);
  return `<p class="pkhead">🎲 ${T('Hoy toca…', 'Today it is…')}</p>
    ${hero(c, coverURL(p))}
    <span class="badge" style="--c:${col(c.color)}">${esc(emo(c))} ${esc(c.name)}</span>
    <h2>${esc(p.name)}</h2>
    <p class="sub">${facts.map(esc).join(' · ')}${open}</p>
    ${evHTML(p, true)}
    ${tags.length ? `<div class="chips dtags">${tags.join('')}</div>` : ''}
    ${p.dishes ? `<div class="notes dish"><b>${T('🍴 Qué pedir', '🍴 What to order')}</b>\n${esc(p.dishes)}</div>` : ''}
    ${p.who ? `<p class="hint">${T('👤 Te lo recomendó ', '👤 Recommended by ')}<b>${esc(p.who)}</b></p>` : ''}
    <div class="acts"><a href="#" id="pk-more">${T('Ver ficha', 'Details')}</a><a href="#" id="pk-again">🎲 ${T('Otro', 'Another')}</a><a class="main ${dir ? '' : 'off'}" href="${esc(dir || '#')}" target="_blank" rel="noopener">${T('Cómo llegar', 'Directions')}</a></div>
    <p class="hint" style="text-align:center">${poolSize > 1 ? T(`Elegido entre ${poolSize} sitios.`, `Chosen from ${poolSize} places.`) : T('Es el único que encaja.', 'It is the only one that fits.')} <a href="#" id="pk-back">${T('Cambiar lo que me apetece', 'Change what I fancy')}</a></p>`;
}

// Shows one place of the pool; "Otro" does not repeat a place until all have come up.
function pickOne() {
  const pool = pickPool(U.pick || PICK0());
  if (!pool.length) return openPick();
  const p = pickFrom(pool, seen);
  openSheet(pickedHTML(p, pool.length));
  onLink('#pk-more', () => openDetail(p.id));
  onLink('#pk-again', pickOne);
  onLink('#pk-back', openPick);
}
