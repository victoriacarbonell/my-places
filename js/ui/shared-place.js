/** A place of a shared list: its card in the list, and its sheet. */
import { $, col, esc, okUrl, toast } from '../core/dom.js';
import { T } from '../core/i18n.js';
import { priceTxt, samePlace } from '../core/places.js';
import { dist, fmtD, me } from '../core/position.js';
import { D, save } from '../core/store.js';
import { gmapsUrl, openDetail } from './detail.js';
import { hero } from './html.js';
import { openSList } from './shared-list.js';
import { confirmTap, openSheet } from './sheet.js';
import { renderAll } from './views.js';
import { sb } from '../cloud/client.js';
import { fromShared, isOwner, meId, SL, slDo, slist } from '../cloud/shared.js';

const mineOf = (sp) => D.places.find((x) => samePlace(x, sp));
const addedBy = (sp) => esc(sp.by_name || T('alguien', 'someone'));

export function sharedCard(sp) {
  const d = me && sp.lat != null ? dist(me, sp) : Infinity;
  const facts =
    esc([sp.cat_name, priceTxt(sp.price), sp.city].filter(Boolean).join(' · ')) +
    (d < Infinity ? ' · ' + fmtD(d) : '');
  const saved = mineOf(sp)
    ? `<span class="rt"><span class="st been">${T('Lo tienes', 'Saved')}</span></span>`
    : '';
  return `<li><button class="card" data-sp="${esc(sp.id)}"><span class="emo" data-tint="${col(sp.color)}">${esc(sp.emoji || '📍')}</span><span class="ct"><b>${esc(sp.name)}</b><small>${facts}</small><em>${T('Lo añadió ', 'Added by ')}${addedBy(sp)}</em></span>${saved}</button></li>`;
}

function tagsHTML(sp) {
  const tags = Array.isArray(sp.tags) ? sp.tags.filter((t) => typeof t === 'string') : [];
  if (!sp.price && !tags.length) return '';
  const price = sp.price ? `<span class="chip pr">${priceTxt(sp.price)}</span>` : '';
  return `<div class="chips dtags">${price}${tags.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>`;
}

function linksHTML(sp) {
  const web = okUrl(sp.web),
    dir = sp.lat != null ? `https://www.google.com/maps/dir/?api=1&destination=${sp.lat},${sp.lng}` : '';
  return `<div class="acts"><a class="${web ? '' : 'off'}" href="${esc(web || '#')}" target="_blank" rel="noopener">Web</a><a href="${esc(gmapsUrl(sp))}" target="_blank" rel="noopener">Google Maps</a><a class="main ${dir ? '' : 'off'}" href="${esc(dir || '#')}" target="_blank" rel="noopener">${T('Cómo llegar', 'Directions')}</a></div>`;
}

function placeHTML(l, sp, canRemove) {
  const where =
    [sp.address, sp.city, sp.country].filter(Boolean).join(' · ') || T('Sin dirección', 'No address');
  return `<button class="back" id="ss-back">‹ ${esc(l.name)}</button>
    ${hero({ color: sp.color || '#94a3b8', emoji: sp.emoji || '📍' }, null)}
    <span class="badge" data-tint="${col(sp.color)}">${esc(sp.emoji || '📍')} ${esc(sp.cat_name || '')}</span>
    <h2>${esc(sp.name)}</h2>
    <p class="sub">${esc(where)}</p>
    ${tagsHTML(sp)}
    <p class="hint">${T('👤 Lo añadió ', '👤 Added by ')}<b>${addedBy(sp)}</b></p>
    ${sp.dishes ? `<div class="notes dish"><b>${T('🍴 Qué pedir', '🍴 What to order')}</b>\n${esc(sp.dishes)}</div>` : ''}
    ${sp.notes ? `<div class="notes">${esc(sp.notes)}</div>` : ''}
    ${linksHTML(sp)}
    ${mineOf(sp) ? `<button class="btn wide" id="ss-mine">✓ ${T('Ya está en tus sitios · ver', 'Already in your places · see it')}</button>` : `<button class="btn main wide" id="ss-save">${T('Guardar en mis sitios', 'Save to my places')}</button>`}
    ${canRemove ? `<button class="btn danger wide" id="ss-del">${T('Quitar de la lista', 'Remove from the list')}</button>` : ''}`;
}

function wirePlace(listId, sp) {
  $('#ss-back').onclick = () => openSList(listId);
  const mine = $('#ss-mine');
  if (mine) mine.onclick = () => openDetail(mineOf(sp).id);
  const keep = $('#ss-save');
  if (keep)
    keep.onclick = () => {
      D.places.push(fromShared(sp));
      save();
      renderAll();
      toast(T('Guardado en tus sitios', 'Saved to your places'));
      openSPlace(listId, sp.id);
    };
  const remove = $('#ss-del');
  if (remove)
    remove.onclick = async () => {
      if (!confirmTap('ssd')) {
        remove.textContent = T('Toca otra vez para quitarlo', 'Tap again to remove it');
        return;
      }
      if (!(await slDo(sb.from('shared_places').delete().eq('list_id', listId).eq('id', sp.id)))) return;
      toast(T('Quitado de la lista', 'Removed from the list'));
      openSList(listId);
    };
}

export function openSPlace(listId, id) {
  const l = slist(listId),
    sp = SL.places.find((x) => x.id === id && x.list_id === listId);
  if (!l || !sp) return openSList(listId);
  // Whoever added it, and the list's owner, can take it out.
  openSheet(placeHTML(l, sp, sp.added_by === meId() || isOwner(l)));
  wirePlace(listId, sp);
}
