/** The search under "Ubicación" in the add form: Photon near you or the map, with Nominatim as fallback. */
import { $, esc } from '../core/dom.js';
import { T } from '../core/i18n.js';
import { searchPlaces } from '../io/geo.js';
import { autoFill, draft } from './draft.js';
import { openForm } from './form.js';
import { bias } from './map.js';
import { applyItem } from './paste.js';

const resultHTML = (it, i) =>
  `<li><button type="button" data-i="${i}"><b>${esc(it.name)}</b>${esc([it.address, it.city].filter(Boolean).join(', '))}</button></li>`;

export async function geoSearch() {
  const q = $('#geoQ').value.trim(),
    list = $('#geoRes');
  if (!q) return;
  list.innerHTML = `<li class="hint">${T('Buscando…', 'Searching…')}</li>`;
  const items = await searchPlaces(q, bias());
  if (!items.length) {
    list.innerHTML = `<li class="hint">${T('Sin resultados. Prueba con la dirección o usa “Elegir en el mapa”.', 'No results. Try the address or use “Pick on the map”.')}</li>`;
    return;
  }
  list.innerHTML = items.map(resultHTML).join('');
  for (const b of list.querySelectorAll('button'))
    b.onclick = () => {
      // A new place: what was found for the old one does not apply.
      Object.assign(draft, { address: '', city: '', region: '', country: '' });
      applyItem(items[+b.dataset.i]);
      openForm(true);
      autoFill();
    };
}
