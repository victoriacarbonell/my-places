/** The add / edit form of a place. The place being edited is the draft (see draft.js). */
import { $, esc, toast, today, uid } from '../core/dom.js';
import { T } from '../core/i18n.js';
import { PH, pics, setPhoto } from '../core/photos.js';
import { PRICES, tagsOf } from '../core/places.js';
import { me } from '../core/position.js';
import { D, emo, people, save, U } from '../core/store.js';
import { addCat } from './categories.js';
import { autoFill, draft, newDraft, setDraft } from './draft.js';
import { emojiGrid, wireEmoji } from './emoji.js';
import { photosHTML, wirePhotos } from './form-photos.js';
import { tagsHTML, takeTag, wireTags } from './form-tags.js';
import { locate } from './location.js';
import { endPick, map, startPick } from './map.js';
import { applyItem, forgetPaste, takeText } from './paste.js';
import { geoSearch } from './place-search.js';
import { closeSheet, onEnter, openSheet } from './sheet.js';
import { renderAll } from './views.js';

export function openNewPlace() {
  endPick();
  forgetPaste();
  setDraft(newDraft());
  openForm();
}

export function editPlace(p) {
  setDraft({ ...structuredClone(p), _catAuto: false });
  openForm();
}

const STATUS = () => [
  ['want', T('Pendiente', 'To visit')],
  ['been', T('Ya he ido', 'Been there')],
];
const AGAIN = () => [
  ['yes', T('👍 Sí', '👍 Yes')],
  ['no', '👎 No'],
];
const toggle = (id, attr, options, current) =>
  `<div class="tog" id="${id}">${options.map(([v, t]) => `<button type="button" data-${attr}="${v}" class="${current === v ? 'on' : ''}">${t}</button>`).join('')}</div>`;

function linkHTML(p) {
  const alts = (p._alts || []).map(
    (it, i) =>
      `<li><button type="button" data-a="${i}"><b>${esc(it.name)}</b>${esc([it.address, it.city].filter(Boolean).join(', '))}</button></li>`,
  );
  const paste = navigator.clipboard?.readText
    ? `<button type="button" class="btn" id="f-paste">${T('📋 Pegar', '📋 Paste')}</button>`
    : '';
  return `<div class="lrow"><label for="f-gmaps">${T('Enlace de Google Maps, Instagram o TikTok', 'Google Maps, Instagram or TikTok link')}</label>${paste}</div>
    <textarea id="f-gmaps" rows="2" placeholder="${T('Pega aquí lo que copias con Compartir y relleno el resto', 'Paste what you copy with Share and I will fill in the rest')}">${esc(p.gmaps)}</textarea>
    <p class="auto ${p._busy ? 'busy' : ''}" id="f-auto" role="status"${p._auto ? '' : ' hidden'}>${esc(p._auto)}</p>
    ${alts.length ? `<p class="hint">${T('¿No es este? Otros resultados:', 'Not this one? Other results:')}</p><ul id="altRes">${alts.join('')}</ul>` : ''}`;
}

function nameAndTypeHTML(p) {
  const types = D.cats.map(
    (c) =>
      `<option value="${esc(c.id)}"${p.cat === c.id ? ' selected' : ''}>${esc(emo(c) + ' ' + c.name)}</option>`,
  );
  return `<label for="f-name">${T('Nombre', 'Name')}</label>
    <input id="f-name" data-f="name" value="${esc(p.name)}" placeholder="${T('Ej. La Trastienda Vintage', 'E.g. The Corner Café')}" autocomplete="off">
    <label for="f-cat">${T('Tipo', 'Type')}</label>
    <div class="row" style="margin-top:0"><select id="f-cat">${types.join('')}</select><button type="button" class="btn" id="f-newcat" style="flex:none">${T('+ Nuevo', '+ New')}</button></div>
    <div class="row erow" id="f-catbox" hidden><button type="button" class="ebtn" id="f-cate" data-v="📍" aria-label="${T('Elegir emoji', 'Choose emoji')}">📍</button><input id="f-catname" placeholder="${T('Nombre del tipo nuevo', 'Name of the new type')}" autocomplete="off"><button type="button" class="btn main" id="f-catadd" style="flex:none">${T('Crear', 'Create')}</button></div>
    ${emojiGrid()}`;
}

function locationHTML(p) {
  const has = p.lat != null;
  const where = has
    ? esc(p.address || T('Ubicación guardada', 'Location saved'))
    : T('Todavía sin ubicación', 'No location yet');
  const field = (k, label) =>
    `<div><label for="f-${k}">${label}</label><input id="f-${k}" data-f="${k}" value="${esc(p[k])}"></div>`;
  return `<label>${T('Ubicación', 'Location')}</label>
    <div class="loc ${has ? 'ok' : ''}">${where}</div>
    <div class="row"><input id="geoQ" type="search" placeholder="${T('Busca el nombre o la dirección', 'Search by name or address')}" value="${esc(p.name)}"><button type="button" class="btn main" id="geoGo" style="flex:none">${T('Buscar', 'Search')}</button></div>
    <ul id="geoRes"></ul>
    <div class="row"><button type="button" class="btn" id="pickMap">${T('Elegir en el mapa', 'Pick on the map')}</button><button type="button" class="btn" id="useMe">${T('Estoy aquí', 'I am here')}</button></div>
    <div class="trio">${field('city', T('Ciudad', 'City'))}${field('region', T('Región', 'Region'))}${field('country', T('País', 'Country'))}</div>`;
}

const linksHTML = (p) => `<label for="f-web">${T('Página web o Instagram', 'Website or Instagram')}</label>
    <input id="f-web" data-f="web" type="url" value="${esc(p.web)}" placeholder="https://…" inputmode="url">
    <label for="f-hours">${T('Horario', 'Opening hours')}</label>
    <input id="f-hours" data-f="hours" value="${esc(p.hours)}" placeholder="Mo-Fr 09:00-14:00,17:00-20:00; Sa 10:00-14:00; Su off" autocomplete="off">
    <p class="hint">${T('Se rellena solo desde OpenStreetMap cuando lo tiene. Días: Mo Tu We Th Fr Sa Su.', 'Filled in from OpenStreetMap when it has them. Days: Mo Tu We Th Fr Sa Su.')}</p>
    <label for="f-source">${T('Dónde lo descubriste', 'Where you found it')}</label>
    <input id="f-source" data-f="source" type="url" value="${esc(p.source)}" placeholder="${T('Enlace al reel, TikTok o post', 'Link to the reel, TikTok or post')}" inputmode="url">
    <label for="f-who">${T('Quién te lo recomendó', 'Who recommended it')}</label>
    <input id="f-who" data-f="who" list="f-people" value="${esc(p.who)}" placeholder="${T('Ej. Laura, mi hermana, @cuenta', 'E.g. Laura, my sister, @account')}" autocomplete="off">
    <datalist id="f-people">${people()
      .map((n) => `<option value="${esc(n)}">`)
      .join('')}</datalist>`;

function ratingHTML(p) {
  const stars = [1, 2, 3, 4, 5].map(
    (i) =>
      `<button type="button" data-r="${i}" class="${i <= (p.rating || 0) ? 'f' : ''}" aria-label="${i} ${T('estrellas', 'stars')}">★</button>`,
  );
  const prices = ['–', ...PRICES].map(
    (t, i) =>
      `<button type="button" data-pr="${i}" class="${(p.price || 0) === i ? 'on' : ''}" aria-label="${i ? t : T('Sin precio', 'No price')}">${t}</button>`,
  );
  return `<label>${T('Valoración', 'Rating')}</label>
    <div class="rate" id="f-rate">${stars.join('')}</div>
    ${toggle('f-status', 'status', STATUS(), p.status)}
    <div id="f-diary"${p.status === 'been' ? '' : ' hidden'}>
      <label for="f-visited">${T('Fecha de la visita', 'Date of the visit')}</label>
      <input id="f-visited" data-f="visited" type="date" value="${esc(p.visited)}" max="${today()}">
      <label>${T('¿Repetirías?', 'Would you go back?')}</label>
      ${toggle('f-again', 'again', AGAIN(), p.again)}
    </div>
    <label>${T('Precio', 'Price')}</label>
    <div class="tog" id="f-price">${prices.join('')}</div>`;
}

function datesAndNotesHTML(p) {
  const dated = !!(p.starts || p.ends);
  return `<label for="f-dishes">${T('Qué pedir', 'What to order')}</label>
    <textarea id="f-dishes" data-f="dishes" rows="2" placeholder="${T('Lo que te recomendaron probar o lo que te gustó', 'What you were told to try, or what you liked')}">${esc(p.dishes || '')}</textarea>
    <div class="checks" style="margin-top:16px"><label><input type="checkbox" id="f-dated"${dated ? ' checked' : ''}> ${T('Solo durante unas fechas', 'Only on certain dates')}</label></div>
    <div id="f-dates"${dated ? '' : ' hidden'}>
      <div class="duo"><div><label for="f-starts">${T('Desde', 'From')}</label><input id="f-starts" data-f="starts" type="date" value="${esc(p.starts || '')}"></div><div><label for="f-ends">${T('Hasta', 'Until')}</label><input id="f-ends" data-f="ends" type="date" value="${esc(p.ends || '')}"></div></div>
      <p class="hint">${T('Para mercadillos, exposiciones o pop-ups. La app te avisa cuando les quede una semana.', 'For markets, exhibitions or pop-ups. The app lets you know when they have a week left.')}</p>
    </div>
    <label for="f-notes">${T('Notas', 'Notes')}</label>
    <textarea id="f-notes" data-f="notes" rows="3" placeholder="${T('Cuándo ir, con quién, cualquier cosa…', 'When to go, who with, anything…')}">${esc(p.notes)}</textarea>`;
}

const SECTIONS = [
  linkHTML,
  photosHTML,
  nameAndTypeHTML,
  locationHTML,
  linksHTML,
  ratingHTML,
  tagsHTML,
  datesAndNotesHTML,
];

const formHTML = (p) => `<h2>${p.id ? T('Editar sitio', 'Edit place') : T('Nuevo sitio', 'New place')}</h2>
    <form id="f" novalidate>
      ${SECTIONS.map((section) => section(p)).join('\n')}
      <div class="row" style="margin-top:20px"><button type="button" class="btn" id="f-cancel">${T('Cancelar', 'Cancel')}</button><button type="submit" class="btn main">${T('Guardar', 'Save')}</button></div>
    </form>`;

async function pasteLink() {
  const text = await navigator.clipboard.readText().catch(() => ''); // permission refused
  if (text.trim()) takeText(text);
  else
    toast(
      T(
        'No hay nada copiado. Copia el enlace con Compartir → Copiar enlace',
        'Nothing copied. Copy the link with Share → Copy link',
      ),
    );
}

function wireLink(s) {
  let wait;
  $('#f-gmaps').addEventListener('input', (e) => {
    const text = e.target.value;
    clearTimeout(wait);
    if (!text.trim()) {
      draft.gmaps = '';
      forgetPaste();
      return;
    }
    // Once the person stops typing or the paste has arrived.
    wait = setTimeout(() => {
      if (/https?:\/\//.test(text)) takeText(text);
      else draft.gmaps = text.trim();
    }, 400);
  });
  const paste = $('#f-paste');
  if (paste) paste.onclick = pasteLink;
  const alts = draft._alts || [];
  for (const b of s.querySelectorAll('#altRes button'))
    b.onclick = () => {
      Object.assign(draft, { address: '', city: '', region: '', country: '', lat: null, _alts: [] });
      applyItem(alts[+b.dataset.a]);
      openForm(true);
      autoFill();
    };
}

function wireType(s) {
  $('#f-cat').onchange = (e) => {
    draft.cat = e.target.value;
    draft._catAuto = false;
  };
  wireEmoji(s);
  $('#f-newcat').onclick = () => {
    $('#f-catbox').hidden = false;
    $('#f-catname').focus();
  };
  $('#f-catadd').onclick = () => {
    const name = $('#f-catname').value.trim();
    if (!name) return;
    Object.assign(draft, { cat: addCat(name, $('#f-cate').dataset.v).id, _catAuto: false });
    openForm(true);
    toast(T('Tipo “' + name + '” creado', 'Type “' + name + '” created'));
  };
}

function wireLocation() {
  $('#geoGo').onclick = geoSearch;
  onEnter($('#geoQ'), geoSearch);
  $('#pickMap').onclick = startPick;
  $('#useMe').onclick = () =>
    locate(() => {
      Object.assign(draft, { lat: +me.lat.toFixed(6), lng: +me.lng.toFixed(6) });
      openForm(true);
      autoFill();
    });
}

/** Calls `choose(button)` when a button inside `q` is tapped, then `show(button)` for each of them. */
function onToggle(s, q, choose, show) {
  const buttons = [...s.querySelectorAll(`${q} button`)];
  for (const b of buttons)
    b.onclick = () => {
      choose(b);
      for (const x of buttons) show(x, b);
    };
}

function wireChoices(s) {
  onToggle(
    s,
    '#f-rate',
    (b) => (draft.rating = draft.rating === +b.dataset.r ? 0 : +b.dataset.r),
    (x) => x.classList.toggle('f', +x.dataset.r <= draft.rating),
  );
  onToggle(
    s,
    '#f-status',
    (b) => {
      draft.status = b.dataset.status;
      $('#f-diary').hidden = draft.status !== 'been';
      if (draft.status === 'been' && !draft.visited) $('#f-visited').value = draft.visited = today();
    },
    (x, b) => x.classList.toggle('on', x === b),
  );
  onToggle(
    s,
    '#f-again',
    (b) => (draft.again = draft.again === b.dataset.again ? '' : b.dataset.again),
    (x) => x.classList.toggle('on', x.dataset.again === draft.again),
  );
  onToggle(
    s,
    '#f-price',
    (b) => (draft.price = +b.dataset.pr),
    (x, b) => x.classList.toggle('on', x === b),
  );
}

function wireDates() {
  $('#f-dated').onchange = (e) => {
    $('#f-dates').hidden = !e.target.checked;
    if (e.target.checked) return;
    draft.starts = draft.ends = '';
    $('#f-starts').value = $('#f-ends').value = '';
  };
}

function wireForm(s) {
  for (const el of s.querySelectorAll('[data-f]'))
    el.addEventListener('input', () => {
      draft[el.dataset.f] = el.value;
    });
  for (const wire of [wireLink, wireType, wireLocation, wireChoices, wirePhotos, wireTags, wireDates])
    wire(s);
  $('#f-cancel').onclick = () => {
    closeSheet();
    setDraft(null);
  };
  $('#f').onsubmit = (e) => {
    e.preventDefault();
    saveDraft();
  };
}

/** Draws the form for the draft. `keep`: it is the same form drawn again, so keep the scroll. */
export function openForm(keep) {
  draft._ph ??= pics(draft);
  draft._new ??= {};
  openSheet(formHTML(draft), keep);
  wireForm($('#sheet'));
}

// What stops it being saved, with the field to fix; null if nothing.
function problem(p) {
  if (!p.name) return [T('Ponle un nombre', 'Give it a name'), '#f-name'];
  if (p.starts && p.ends && p.ends < p.starts)
    return [T('La fecha «Hasta» es anterior a «Desde»', 'The “Until” date is before “From”'), '#f-ends'];
  return null;
}

// Stores the photos added, and deletes the ones taken out. Returns the place's new list of keys.
function keepPhotos(p) {
  const keys = p._ph || pics(p),
    added = p._new || {},
    old = D.places.find((x) => x.id === p.id)?.photos || [];
  // Keys of cloud photos not downloaded yet (not shown in the form) are kept, after the others.
  const pending = old.filter((k) => !PH.has(k) && !keys.includes(k));
  for (const k of keys) if (added[k]) setPhoto(k, added[k]);
  for (const k of old) if (!keys.includes(k) && !pending.includes(k)) setPhoto(k, null);
  return [...keys, ...pending];
}

const WORKING = ['_catAuto', '_auto', '_busy', '_alts', '_c', '_photo', '_ph', '_new'];

function tidy(p) {
  const typed = $('#f-tag')?.value;
  if (typed?.trim()) takeTag(p, typed); // a tag typed but not added yet
  p.photos = keepPhotos(p);
  for (const k of WORKING) delete p[k];
  for (const k of ['city', 'region', 'country', 'dishes', 'starts', 'ends']) p[k] = (p[k] || '').trim();
  p.tags = tagsOf(p);
  p.price ||= 0;
}

function store(p) {
  const i = D.places.findIndex((x) => x.id === p.id);
  if (p.id && i > -1) D.places[i] = p;
  else {
    p.id ||= uid();
    p.created ||= Date.now();
    D.places.push(p);
  }
}

function saveDraft() {
  const p = draft;
  p.name = (p.name || '').trim();
  const wrong = problem(p);
  if (wrong) {
    toast(wrong[0]);
    $(wrong[1]).focus();
    return;
  }
  tidy(p);
  store(p);
  save();
  closeSheet();
  renderAll();
  if (p.lat != null && U.view === 'map') map.setView([p.lat, p.lng], Math.max(map.getZoom(), 15));
  toast(
    p.lat != null
      ? T('Guardado', 'Saved')
      : T(
          'Guardado sin ubicación: solo saldrá en la lista',
          'Saved without a location: it will only show in the list',
        ),
  );
  setDraft(null);
  forgetPaste();
}
