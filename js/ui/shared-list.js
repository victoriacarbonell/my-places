/** One shared list: its places and people, the invite link and, for its owner, managing it. */
import { $, esc, toast } from '../core/dom.js';
import { T } from '../core/i18n.js';
import { U } from '../core/store.js';
import { fitAll } from './map.js';
import { sendLink } from './share-out.js';
import { openSAdd } from './shared-add.js';
import { openShared } from './shared-home.js';
import { openSPlace, sharedCard } from './shared-place.js';
import { closeSheet, confirmTap, onLink, onSheet, openSheet } from './sheet.js';
import { renderAll, setView } from './views.js';
import { sb } from '../cloud/client.js';
import { isOwner, meId, newCode, refreshShared, slDo, slist, slMembers, slPlaces } from '../cloud/shared.js';

const memberName = (x) => esc(x.name || T('Sin nombre', 'No name'));

function manageHTML(l, members) {
  const others = members
    .filter((x) => x.user_id !== l.owner)
    .map(
      (x) =>
        `<div class="mng"><span style="flex:1">${memberName(x)}</span><button class="btn" data-kick="${esc(x.user_id)}" style="flex:none">${T('Quitar', 'Remove')}</button></div>`,
    );
  return `<details class="tbl" style="margin-top:16px"><summary>${T('Gestionar la lista', 'Manage the list')}</summary>
    ${others.join('')}
    <button class="btn wide" id="sl-code">${T('Crear un enlace de invitación nuevo', 'Make a new invite link')}</button><p class="hint">${T('El enlace anterior dejará de funcionar. Quien ya está dentro sigue dentro.', 'The old link will stop working. People already in stay in.')}</p>
    <button class="btn danger wide" id="sl-del">${T('Borrar la lista para todos', 'Delete the list for everyone')}</button></details>`;
}

function listHTML(l) {
  const places = slPlaces(l.id),
    members = slMembers(l.id),
    own = isOwner(l);
  const title = own
    ? `<input class="ptitle" id="sl-name" value="${esc(l.name)}" maxlength="80" aria-label="${T('Nombre de la lista', 'List name')}">`
    : `<h2>${esc(l.emoji || '👯')} ${esc(l.name)}</h2>`;
  const people = members.map(
    (x) => memberName(x) + (x.user_id === l.owner ? T(' (creó la lista)', ' (made the list)') : ''),
  );
  return `<div id="sl-one"><button class="back" id="sl-back">‹ ${T('Listas compartidas', 'Shared lists')}</button>
    ${title}
    <p class="sub">${people.join(', ')}</p>
    <div class="acts">
      <a href="#" id="sl-inv" class="main">${T('Invitar', 'Invite')}</a>
      <a href="#" id="sl-map" class="${places.some((p) => p.lat != null) ? '' : 'off'}">${T('Ver en el mapa', 'See on map')}</a>
      <a href="#" id="sl-addp">${T('Añadir sitios', 'Add places')}</a></div>
    ${places.length ? `<ul class="cards" id="sl-list">${places.map(sharedCard).join('')}</ul>` : `<p class="hint">${T('La lista está vacía. Añade sitios tuyos o invita a alguien para que añada los suyos.', 'The list is empty. Add some of your places or invite someone to add theirs.')}</p>`}
    ${own ? manageHTML(l, members) : `<button class="btn danger wide" id="sl-leave" style="margin-top:16px">${T('Salir de la lista', 'Leave the list')}</button>`}</div>`;
}

function invite(l) {
  const url = location.origin + location.pathname + '#j=' + l.code;
  const title = T(`Únete a mi lista «${l.name}» en Mis sitios`, `Join my list “${l.name}” on Mis sitios`);
  sendLink(
    title,
    url,
    T(
      'Enlace de invitación copiado. Envíaselo solo a quien quieras invitar.',
      'Invite link copied. Send it only to the people you want to invite.',
    ),
  );
}

function showOnMap(id) {
  U.slist = id;
  delete U.plan;
  closeSheet();
  setView('map');
  renderAll();
  fitAll();
}

function wireList(l) {
  const id = l.id;
  $('#sl-back').onclick = () => openShared();
  const name = $('#sl-name');
  if (name)
    name.onchange = () => {
      const v = name.value.trim();
      if (v)
        slDo(
          sb
            .from('shared_lists')
            .update({ name: v.slice(0, 80) })
            .eq('id', id),
        );
    };
  onLink('#sl-inv', () => invite(l));
  onLink('#sl-map', () => showOnMap(id));
  onLink('#sl-addp', () => openSAdd(id));
  const cards = $('#sl-list');
  if (cards)
    cards.onclick = (e) => {
      const b = e.target.closest('[data-sp]');
      if (b) openSPlace(id, b.dataset.sp);
    };
}

/** Calls `act` on the second tap of the button `q`; the first only changes its text to `sure`. */
function onSecondTap(button, key, sure, act) {
  if (button)
    button.onclick = () => {
      if (confirmTap(key)) return act();
      button.textContent = sure;
    };
}

// Out of the list (deleted, or you left it): back to the lists.
function gone(id, message) {
  if (U.slist === id) delete U.slist;
  renderAll();
  openShared(true);
  toast(message);
}

function wireManage(l) {
  const id = l.id;
  for (const b of $('#sheet').querySelectorAll('[data-kick]'))
    onSecondTap(b, 'k' + b.dataset.kick, T('¿Seguro?', 'Sure?'), async () => {
      if (await slDo(sb.from('shared_members').delete().eq('list_id', id).eq('user_id', b.dataset.kick)))
        openSList(id, true);
    });
  const code = $('#sl-code');
  if (code)
    code.onclick = async () => {
      if (!(await slDo(sb.from('shared_lists').update({ code: newCode() }).eq('id', id)))) return;
      toast(
        T('Enlace nuevo creado. Toca «Invitar» para enviarlo.', 'New link made. Tap “Invite” to send it.'),
        4000,
      );
      openSList(id, true);
    };
  onSecondTap(
    $('#sl-del'),
    'sld',
    T('Toca otra vez: se borra para todos', 'Tap again: it is deleted for everyone'),
    async () => {
      if (await slDo(sb.from('shared_lists').delete().eq('id', id)))
        gone(id, T('Lista borrada', 'List deleted'));
    },
  );
  onSecondTap($('#sl-leave'), 'sll', T('Toca otra vez para salir', 'Tap again to leave'), async () => {
    if (await slDo(sb.from('shared_members').delete().eq('list_id', id).eq('user_id', meId())))
      gone(id, T('Has salido de la lista', 'You left the list'));
  });
}

/** `keep`: it is the same list drawn again (after a change, or once reloaded). */
export function openSList(id, keep) {
  const l = slist(id);
  if (!l) return openShared();
  openSheet(listHTML(l), keep);
  wireList(l);
  wireManage(l);
  if (!keep)
    refreshShared()
      .then(() => onSheet('sl-one') && openSList(id, true))
      .catch(() => null); // offline: the saved copy stays
}
