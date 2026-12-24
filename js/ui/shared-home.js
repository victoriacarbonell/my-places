/** "Listas compartidas", the third tab of Planes: the lists you are in, and making a new one. */
import { $, esc, toast } from '../core/dom.js';
import { LANG, nPlaces, T } from '../core/i18n.js';
import { planTabs, wireTabs } from './plans.js';
import { openSList } from './shared-list.js';
import { onEnter, onSheet, openSheet, typed } from './sheet.js';
import { sb, session } from '../cloud/client.js';
import { openLogin } from '../cloud/login.js';
import { isOwner, myLists, newCode, refreshShared, slDo, slMembers, slPlaces } from '../cloud/shared.js';

const head = () =>
  planTabs('shared') + `<div id="sl-home"><h2>${T('Listas compartidas', 'Shared lists')}</h2>`;

const noCloudHTML = () =>
  head() +
  `<p class="sub">${T('Listas en las que tus amigos y tú añadís sitios y los veis todos en el mapa.', 'Lists where you and your friends add places and see them all on the map.')}</p><p class="hint">${T('Necesitan la nube, y esta copia de la app no la tiene configurada.', 'They need the cloud, and this copy of the app does not have it set up.')}</p></div>`;

const signInHTML = () =>
  head() +
  `<p class="sub">${T('Crea una lista con tus amigos: cada uno añade sus sitios y todos los veis en el mapa.', 'Make a list with your friends: each of you adds places and you all see them on the map.')}</p>
    <p class="hint">${T('Para usarlas, inicia sesión. Tus sitios personales siguen siendo solo tuyos.', 'Sign in to use them. Your own places stay yours only.')}</p><button class="btn main wide" id="sl-login">${T('Iniciar sesión', 'Sign in')}</button></div>`;

function listRow(l) {
  const places = slPlaces(l.id),
    members = slMembers(l.id);
  const people = `${members.length} ${members.length === 1 ? T('persona', 'person') : T('personas', 'people')}`;
  const by = isOwner(l)
    ? ''
    : ' · ' + T('de ', 'by ') + esc(members.find((x) => x.user_id === l.owner)?.name || '');
  const emojis = places
    .slice(0, 5)
    .map((p) => esc(p.emoji || '📍'))
    .join('');
  return `<li><button data-sl="${esc(l.id)}"><span><b>${esc(l.emoji || '👯')} ${esc(l.name)}</b><small>${nPlaces(places.length)} · ${people}${by}</small></span><span class="pe">${emojis}</span></button></li>`;
}

function listsHTML(lists, fresh) {
  const none = fresh
    ? T(
        'Aún no estás en ninguna lista. Crea una, o pide a alguien su enlace de invitación.',
        'You are not in any list yet. Create one, or ask someone for their invite link.',
      )
    : T('Cargando…', 'Loading…');
  return (
    head() +
    `<p class="sub">${T('Tus amigos y tú añadís sitios a la misma lista. Solo la ve quien tenga el enlace de invitación.', 'You and your friends add places to the same list. Only people with the invite link can see it.')}</p>
    ${lists.length ? `<ul class="plist">${lists.map(listRow).join('')}</ul>` : `<p class="hint">${none}</p>`}
    <div class="row" style="margin-top:14px"><input id="sl-new" placeholder="${T('Nueva lista (ej. Cenas con las amigas)', 'New list (e.g. Dinners with friends)')}" autocomplete="off" maxlength="80"><button class="btn main" id="sl-add" style="flex:none">${T('Crear', 'Create')}</button></div></div>`
  );
}

async function newList() {
  const name = typed($('#sl-new'));
  if (!name) return;
  const id = crypto.randomUUID();
  const made = await slDo(
    sb.from('shared_lists').insert({ id, name: name.slice(0, 80), emoji: '👯', code: newCode() }),
    T('No se ha podido crear la lista. ¿Tienes conexión?', 'Could not create the list. Are you online?'),
  );
  if (made) openSList(id);
}

// Redrawn when the lists arrive: keep what was being typed as the new list's name.
function redraw() {
  const input = $('#sl-new'),
    { value } = input,
    focused = document.activeElement === input;
  openShared(true);
  const again = $('#sl-new');
  again.value = value;
  if (focused) again.focus();
}

function reload(shown) {
  refreshShared()
    .then(() => onSheet('sl-home') && redraw())
    .catch(() => {
      if (!onSheet('sl-home')) return;
      if (!shown) redraw();
      toast(T('Sin conexión: te enseño la última copia guardada', 'Offline: showing the last saved copy'));
    });
}

/** `fresh`: the lists were just reloaded, so do not reload them again. */
export function openShared(fresh) {
  if (!sb || !session) {
    openSheet(sb ? signInHTML() : noCloudHTML());
    wireTabs();
    if (sb) $('#sl-login').onclick = () => openLogin(() => openShared());
    return;
  }
  const lists = myLists()
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, LANG));
  openSheet(listsHTML(lists, fresh), true);
  wireTabs();
  for (const b of $('#sheet').querySelectorAll('[data-sl]')) b.onclick = () => openSList(b.dataset.sl);
  $('#sl-add').onclick = newList;
  onEnter($('#sl-new'), newList);
  if (!fresh) reload(lists.length);
}
