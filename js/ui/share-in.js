/** Opening a link someone shared: their places (or plan) are added as places to visit. */
import { $, esc, toast, uid } from '../core/dom.js';
import { EN, nPlaces, T } from '../core/i18n.js';
import { blankPlace, dupOf } from '../core/places.js';
import { D, save } from '../core/store.js';
import { addCat } from './categories.js';
import { fitAll } from './map.js';
import { openPlan } from './plans.js';
import { closeSheet, openSheet } from './sheet.js';
import { fillAreas, renderAll } from './views.js';

function addedAs(by) {
  if (EN)
    return `They will be added as places to visit${by ? ', with “' + esc(by) + '” as who recommended them' : ''}.`;
  return `Se añadirán como pendientes${by ? ', con «' + esc(by) + '» como quien te los recomendó' : ''}.`;
}

const placeRow = (p) => {
  const dup = !!dupOf(p);
  return `<li class="${dup ? 'dup' : ''}"><span class="e">${esc(p.c.emoji)}</span><span><b>${esc(p.name)}</b><small>${esc([p.c.name, p.city].filter(Boolean).join(' · '))}${dup ? T(' · Ya lo tienes', ' · Already saved') : ''}</small></span></li>`;
};

function sharedHTML({ by, places, plan }, fresh) {
  const who = by || T('Alguien', 'Someone');
  const title = plan
    ? `${esc(who)} ${T('te comparte el plan', 'shares the plan')} «${esc(plan)}»`
    : `${esc(who)} ${T('te recomienda', 'recommends')} ${nPlaces(places.length)}`;
  const addText = plan ? T('Añadir el plan', 'Add the plan') : T('Añadir', 'Add') + ' ' + fresh.length;
  return `<h2>${title}</h2>
    <p class="sub">${fresh.length ? addedAs(by) : T('Ya los tienes todos guardados.', 'You already have them all.')}</p>
    <ul class="shlist">${places.map(placeRow).join('')}</ul>
    <div class="row" style="margin-top:16px"><button class="btn" id="si-no">${T('Ahora no', 'Not now')}</button>${fresh.length || plan ? `<button class="btn main" id="si-add">${addText}</button>` : ''}</div>`;
}

// Their stars go in the notes ("★★★★☆ from Ana"): your own rating starts empty.
const starsNote = (p, who) =>
  p.rating ? `${'★'.repeat(p.rating)}${'☆'.repeat(5 - p.rating)} ${T('según', 'from')} ${who}` : '';

function addPlace(p, by, created) {
  const { c, ...fields } = p;
  const place = {
    ...blankPlace(),
    ...fields,
    id: uid(),
    cat: addCat(c.name, c.emoji).id,
    rating: 0,
    notes: [p.notes, starsNote(p, by || T('Alguien', 'Someone'))].filter(Boolean).join('\n'),
    who: by,
    created,
  };
  D.places.push(place);
  return place.id;
}

/** Adds the places you do not have yet. Returns the ids of all of them, yours or new, in order. */
function addAll({ by, places }) {
  const now = Date.now();
  let added = 0;
  return places.map((p) => dupOf(p)?.id || addPlace(p, by, now + added++));
}

function add(shared, fresh) {
  const ids = addAll(shared);
  save();
  renderAll();
  if (shared.plan) {
    const plan = { id: uid(), name: shared.plan, date: '', items: ids };
    D.plans.push(plan);
    save();
    renderAll();
    openPlan(plan.id);
    toast(T('Plan añadido', 'Plan added'));
  } else {
    fitAll();
    closeSheet();
    toast(T('Añadidos ', 'Added ') + nPlaces(fresh.length));
  }
  fillAreas();
}

/** Shows what the link brings, `shared` as readShare gives it, and adds it if the person wants. */
export function openShareIn(shared) {
  if (!shared.places.length) return toast(T('Ese enlace no tiene sitios', 'That link has no places'));
  const fresh = shared.places.filter((p) => !dupOf(p));
  openSheet(sharedHTML(shared, fresh));
  $('#si-no').onclick = closeSheet;
  const button = $('#si-add');
  if (button) button.onclick = () => add(shared, fresh);
}
