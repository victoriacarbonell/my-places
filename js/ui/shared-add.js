/** Adding your places to shared lists: several to one list, or one place to several lists. */
import { $, esc, toast } from '../core/dom.js';
import { LANG, nPlaces, T } from '../core/i18n.js';
import { cat, D, emo } from '../core/store.js';
import { normName } from '../core/text.js';
import { openDetail } from './detail.js';
import { openSList } from './shared-list.js';
import { onSheet, openSheet } from './sheet.js';
import { sb } from '../cloud/client.js';
import { inList, myLists, refreshShared, slDo, slist, toShared } from '../cloud/shared.js';

const NOTES = (id) =>
  `<div class="checks" style="margin-top:12px"><label><input type="checkbox" id="${id}"> ${T('Incluir mis notas y qué pedir', 'Include my notes and what to order')}</label></div>`;
const already = () => T('ya está', 'already in');

// Your places whose name, city or type contain `q`, by name; 80 at most.
function search(q) {
  const words = normName(q);
  return D.places
    .filter((p) => !words || normName([p.name, p.city, cat(p.cat).name].join(' ')).includes(words))
    .sort((x, y) => x.name.localeCompare(y.name, LANG))
    .slice(0, 80);
}

function addHTML(l, q) {
  const option = (p) => {
    const there = inList(l.id, p);
    return `<label><input type="checkbox" data-pid="${esc(p.id)}"${there ? ' disabled checked' : ''}> ${esc(emo(cat(p.cat)))} ${esc(p.name)}<small>${there ? already() : esc(p.city || '')}</small></label>`;
  };
  const options =
    search(q).map(option).join('') ||
    `<p class="hint">${T('No hay sitios con ese nombre.', 'No places with that name.')}</p>`;
  return `<button class="back" id="sa-back">‹ ${esc(l.name)}</button><h2>${T('Añadir sitios tuyos', 'Add your places')}</h2>
    <input id="sa-q" type="search" value="${esc(q)}" placeholder="${T('Buscar en tus sitios', 'Search your places')}">
    <div class="checks col" style="margin-top:10px">${options}</div>
    ${NOTES('sa-notes')}
    <p class="hint">${T('Se comparte una copia: si luego cambias el sitio, la lista no cambia. Tus fotos no se comparten.', 'A copy is shared: if you change the place later, the list does not change. Your photos are not shared.')}</p>
    <div class="row" style="margin-top:12px"><button class="btn main" id="sa-go" disabled>${T('Añadir', 'Add')}</button></div>`;
}

const checked = (attr) => [...$('#sheet').querySelectorAll(`[${attr}]:checked:not(:disabled)`)];

async function addChosen(id) {
  const go = $('#sa-go'),
    notes = $('#sa-notes').checked;
  const rows = checked('data-pid').map((b) =>
    toShared(
      D.places.find((p) => p.id === b.dataset.pid),
      id,
      notes,
    ),
  );
  if (!rows.length) return;
  go.disabled = true;
  if (!(await slDo(sb.from('shared_places').insert(rows)))) {
    go.disabled = false;
    return;
  }
  toast(T('Añadidos ', 'Added ') + nPlaces(rows.length));
  openSList(id);
}

function wireSearch(id) {
  let wait;
  $('#sa-q').oninput = (e) => {
    clearTimeout(wait);
    const q = e.target.value;
    wait = setTimeout(() => {
      openSAdd(id, q);
      const input = $('#sa-q');
      input.focus();
      input.setSelectionRange(q.length, q.length);
    }, 250);
  };
}

/** Choosing your places to add to the list `id`; `q`: what is typed in the search box. */
export function openSAdd(id, q = '') {
  const l = slist(id);
  if (!l) return;
  openSheet(addHTML(l, q), true);
  $('#sa-back').onclick = () => openSList(id);
  wireSearch(id);
  for (const b of $('#sheet').querySelectorAll('[data-pid]'))
    b.onchange = () => {
      const n = checked('data-pid').length;
      $('#sa-go').disabled = !n;
      $('#sa-go').textContent = T('Añadir', 'Add') + (n ? ' ' + nPlaces(n) : '');
    };
  $('#sa-go').onclick = () => addChosen(id);
}

function pickHTML(p) {
  const lists = myLists();
  const option = (l) => {
    const there = inList(l.id, p);
    return `<label><input type="checkbox" data-l="${esc(l.id)}"${there ? ' disabled checked' : ''}> ${esc(l.emoji || '👯')} ${esc(l.name)}${there ? `<small>${already()}</small>` : ''}</label>`;
  };
  const choose = lists.length
    ? `<div class="checks col">${lists.map(option).join('')}</div>${NOTES('spk-notes')}`
    : `<p class="hint">${T('Aún no estás en ninguna lista compartida. Créala en Planes → Listas compartidas.', 'You are not in any shared list yet. Create one in Plans → Shared lists.')}</p>`;
  return `<div id="sp-pick"><h2>${T('Añadir a una lista compartida', 'Add to a shared list')}</h2><p class="sub">${esc(p.name)}</p>
    ${choose}
    <div class="row" style="margin-top:16px"><button class="btn" id="spk-no">${T('Volver', 'Back')}</button>${lists.length ? `<button class="btn main" id="spk-go">${T('Añadir', 'Add')}</button>` : ''}</div></div>`;
}

async function addToLists(p, go) {
  const lists = checked('data-l').map((b) => b.dataset.l);
  if (!lists.length) return openDetail(p.id);
  go.disabled = true;
  const notes = $('#spk-notes').checked;
  if (!(await slDo(sb.from('shared_places').insert(lists.map((l) => toShared(p, l, notes)))))) {
    go.disabled = false;
    return;
  }
  toast(T('Añadido a la lista', 'Added to the list'));
  openDetail(p.id);
}

function drawPick(p) {
  openSheet(pickHTML(p), true);
  $('#spk-no').onclick = () => openDetail(p.id);
  const go = $('#spk-go');
  if (go) go.onclick = () => addToLists(p, go);
}

/** From a place's card: add it to one or more shared lists. */
export function openSPick(id) {
  const p = D.places.find((x) => x.id === id);
  if (!p) return;
  drawPick(p);
  refreshShared()
    .then(() => onSheet('sp-pick') && drawPick(p))
    .catch(() => null); // offline: the saved copy
}
