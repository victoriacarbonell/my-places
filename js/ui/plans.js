/** The plans screens: the list of plans, one plan with its stops, and adding a place to plans. */

/** The tabs at the top of the plans and shared lists screens. */
import { $, col, esc, toast, uid } from '../core/dom.js';
import { nPlaces, T } from '../core/i18n.js';
import { nearestOrder, plan, planPlaces, planRoute, sortedPlans } from '../core/plans.js';
import { dist, fmtD } from '../core/position.js';
import { cat, D, emo, save, saveUI, U } from '../core/store.js';
import { icsPlan } from './calendar.js';
import { openDetail } from './detail.js';
import { fitAll, renderMap } from './map.js';
import { openShareOut } from './share-out.js';
import { openShared } from './shared-home.js';
import { closeSheet, confirmTap, onEnter, onLink, openSheet, typed } from './sheet.js';
import { fmtDay, renderAll, setView } from './views.js';

export const planTabs = (on) =>
  `<div class="tog tabs" id="pl-tabs"><button data-tab="plans" class="${on === 'plans' ? 'on' : ''}">🗓️ ${T('Planes', 'Plans')}</button><button data-tab="shared" class="${on === 'shared' ? 'on' : ''}">👯 ${T('Listas compartidas', 'Shared lists')}</button></div>`;

export function wireTabs() {
  for (const b of $('#sheet').querySelectorAll('#pl-tabs [data-tab]'))
    b.onclick = () => {
      U.ptab = b.dataset.tab;
      saveUI();
      if (U.ptab === 'plans') openPlans();
      else openShared();
    };
}

const newPlan = (name, items = []) => ({ id: uid(), name: name.slice(0, 80), date: '', items });

function planRow(l) {
  const places = planPlaces(l);
  const emojis = places
    .slice(0, 5)
    .map((p) => esc(emo(cat(p.cat))))
    .join('');
  return `<li><button data-plan="${esc(l.id)}"><span><b>${esc(l.name)}</b><small>${l.date ? esc(fmtDay(l.date)) + ' · ' : ''}${nPlaces(places.length)}</small></span><span class="pe">${emojis}</span></button></li>`;
}

export function openPlans() {
  const plans = sortedPlans();
  openSheet(`${planTabs('plans')}<h2>${T('Planes', 'Plans')}</h2>
    <p class="sub">${T('Junta sitios para un día o un viaje y míralos en orden en el mapa.', 'Group places for a day or a trip and see them in order on the map.')}</p>
    ${plans.length ? `<ul class="plist">${plans.map(planRow).join('')}</ul>` : `<p class="hint">${T('Aún no tienes planes. Crea uno y añade sitios desde su ficha, con «Añadir a un plan».', 'You have no plans yet. Create one and add places from their card, with “Add to a plan”.')}</p>`}
    <div class="row" style="margin-top:14px"><input id="pl-new" placeholder="${T('Nuevo plan (ej. Sábado en Valencia)', 'New plan (e.g. Saturday in Lisbon)')}" autocomplete="off"><button class="btn main" id="pl-add" style="flex:none">${T('Crear', 'Create')}</button></div>`);
  wireTabs();
  for (const b of $('#sheet').querySelectorAll('[data-plan]')) b.onclick = () => openPlan(b.dataset.plan);
  const add = () => {
    const name = typed($('#pl-new'));
    if (!name) return;
    const l = newPlan(name);
    D.plans.push(l);
    save();
    openPlan(l.id);
  };
  $('#pl-add').onclick = add;
  onEnter($('#pl-new'), add);
}

function stopHTML(p, i, stops) {
  const prev = stops[i - 1],
    c = cat(p.cat);
  const gap =
    prev?.lat != null && p.lat != null
      ? ' · ' + T('a ', '') + fmtD(dist(prev, p)) + T(' del anterior', ' from the previous one')
      : '';
  return `<li><span class="num" style="--c:${col(c.color)}">${i + 1}</span>
    <button class="pit" data-open="${esc(p.id)}"><b>${esc(p.name)}</b><small>${esc(emo(c))} ${esc(c.name)}${gap}</small></button>
    <span class="pmv"><button data-up="${i}" aria-label="${T('Subir', 'Move up')}"${i ? '' : ' disabled'}>↑</button><button data-down="${i}" aria-label="${T('Bajar', 'Move down')}"${i < stops.length - 1 ? '' : ' disabled'}>↓</button><button data-rm="${i}" aria-label="${T('Quitar del plan', 'Remove from plan')}">×</button></span></li>`;
}

function planActionsHTML(l, stops) {
  const route = planRoute(stops);
  return `<div class="acts">
    <a href="#" id="pl-map">${T('Ver en el mapa', 'See on map')}</a>
    <a href="#" id="pl-sort" class="${stops.length > 2 ? '' : 'off'}">${T('Ordenar por cercanía', 'Sort by distance')}</a>
    <a class="main ${route ? '' : 'off'}" href="${esc(route || '#')}" target="_blank" rel="noopener">${T('Ruta', 'Route')}</a>
    <a href="#" id="pl-share" class="wide">${T('Compartir el plan', 'Share the plan')}</a>
    ${l.date ? `<a href="#" id="pl-cal" class="wide">📅 ${T('Añadir al calendario, con aviso la víspera', 'Add to calendar, with a reminder the day before')}</a>` : ''}</div>`;
}

const planHTML = (l, stops) => `<button class="back" id="pl-back">‹ ${T('Planes', 'Plans')}</button>
  <input class="ptitle" id="pl-name" value="${esc(l.name)}" aria-label="${T('Nombre del plan', 'Plan name')}">
  <div class="row" style="margin-top:4px;align-items:center"><label for="pl-date" style="margin:0;flex:none">${T('Fecha', 'Date')}</label><input id="pl-date" type="date" value="${esc(l.date)}"></div>
  ${stops.length ? `<ol class="pitems">${stops.map(stopHTML).join('')}</ol>${planActionsHTML(l, stops)}` : `<p class="hint">${T('Este plan está vacío. Abre un sitio y toca «Añadir a un plan».', 'This plan is empty. Open a place and tap “Add to a plan”.')}</p>`}
  <button class="btn danger" id="pl-del" style="width:100%;margin-top:6px">${T('Borrar plan', 'Delete plan')}</button>`;

/** Saves a change to plan `l` and draws it again where it was. */
function redrawPlan(l) {
  save();
  renderMap();
  openPlan(l.id, true);
}

function wireStops(l, stops) {
  const s = $('#sheet');
  const move = (i, j) => {
    const items = stops.map((p) => p.id);
    [items[i], items[j]] = [items[j], items[i]];
    l.items = items;
    redrawPlan(l);
  };
  for (const b of s.querySelectorAll('[data-open]')) b.onclick = () => openDetail(b.dataset.open);
  for (const b of s.querySelectorAll('[data-up]')) b.onclick = () => move(+b.dataset.up, +b.dataset.up - 1);
  for (const b of s.querySelectorAll('[data-down]'))
    b.onclick = () => move(+b.dataset.down, +b.dataset.down + 1);
  for (const b of s.querySelectorAll('[data-rm]'))
    b.onclick = () => {
      const gone = stops[+b.dataset.rm].id;
      l.items = l.items.filter((id) => id !== gone);
      redrawPlan(l);
    };
}

function showOnMap(l) {
  U.plan = l.id;
  delete U.slist;
  closeSheet();
  setView('map');
  renderAll();
  fitAll();
}

function deletePlan(l, button) {
  if (!confirmTap('pl')) {
    button.textContent = T('Toca otra vez para borrar el plan', 'Tap again to delete the plan');
    return;
  }
  D.plans = D.plans.filter((x) => x.id !== l.id);
  if (U.plan === l.id) delete U.plan;
  save();
  renderAll();
  openPlans();
  toast(T('Plan borrado', 'Plan deleted'));
}

function wirePlan(l, stops) {
  $('#pl-back').onclick = openPlans;
  $('#pl-name').onchange = (e) => {
    const name = e.target.value.trim();
    if (!name) return;
    l.name = name.slice(0, 80);
    save();
    renderMap();
  };
  $('#pl-date').onchange = (e) => {
    l.date = e.target.value;
    redrawPlan(l);
  };
  wireStops(l, stops);
  onLink('#pl-map', () => showOnMap(l));
  onLink('#pl-sort', () => {
    l.items = nearestOrder(stops).map((p) => p.id);
    redrawPlan(l);
    toast(T('Ordenado por cercanía', 'Sorted by distance'));
  });
  onLink('#pl-share', () => openShareOut(stops, l.name));
  onLink('#pl-cal', () => icsPlan(l));
  $('#pl-del').onclick = (e) => deletePlan(l, e.currentTarget);
}

/** One plan. With `keepScroll`, it is drawn again where it was. */
export function openPlan(id, keepScroll) {
  const l = plan(id);
  if (!l) return openPlans();
  const stops = planPlaces(l);
  openSheet(planHTML(l, stops), keepScroll);
  wirePlan(l, stops);
}

/** From a place: tick the plans it belongs to, or create one. */
export function openPlanPick(pid) {
  const p = D.places.find((x) => x.id === pid);
  if (!p) return;
  const check = (l) =>
    `<label><input type="checkbox" data-pl="${esc(l.id)}"${l.items.includes(pid) ? ' checked' : ''}> ${esc(l.name)}${l.date ? ` <small>${esc(fmtDay(l.date))}</small>` : ''}</label>`;
  openSheet(`<h2>${T('Añadir a un plan', 'Add to a plan')}</h2><p class="sub">${esc(p.name)}</p>
    ${D.plans.length ? `<div class="checks col">${D.plans.map(check).join('')}</div>` : ''}
    <div class="row" style="margin-top:14px"><input id="pp-new" placeholder="${T('Nuevo plan', 'New plan')}" autocomplete="off"><button class="btn" id="pp-add" style="flex:none">${T('Crear', 'Create')}</button></div>
    <div class="row" style="margin-top:16px"><button class="btn main" id="pp-done">${T('Listo', 'Done')}</button></div>`);
  for (const box of $('#sheet').querySelectorAll('[data-pl]'))
    box.onchange = () => {
      const l = plan(box.dataset.pl);
      if (!l) return;
      const others = l.items.filter((x) => x !== pid);
      l.items = box.checked ? [...others, pid] : others;
      save();
      renderMap();
    };
  const add = () => {
    const name = typed($('#pp-new'));
    if (!name) return;
    D.plans.push(newPlan(name, [pid]));
    save();
    openPlanPick(pid);
  };
  $('#pp-add').onclick = add;
  onEnter($('#pp-new'), add);
  $('#pp-done').onclick = () => openDetail(pid);
}
