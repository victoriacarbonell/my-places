/** "Tu mapa recorrido": the countries and cities you have been to, on a world map and as a list. */
import { countryName, countryOf, flag, loadWorld } from '../core/countries.js';
import { $, esc, toast } from '../core/dom.js';
import { LANG, nPlaces, T } from '../core/i18n.js';
import { D, U } from '../core/store.js';
import { closeSheet, onSheetClose, openSheet } from './sheet.js';
import { renderAll, setView } from './views.js';

const plural = (n, [es1, es, en1, en]) => (n === 1 ? T(es1, en1) : T(es, en));
const tile = (value, label) => `<div class="kpi"><b>${value}</b><span>${label}</span></div>`;

/** Places by country: been (code → n), want (only countries not been to) and the cities been to. */
function tally(world) {
  const been = new Map(),
    want = new Map(),
    cities = new Map();
  for (const p of D.places) {
    const c = countryOf(p, world);
    if (!c) continue;
    const count = p.status === 'been' ? been : want;
    count.set(c, (count.get(c) || 0) + 1);
    const k = c + '|' + p.city;
    if (p.status === 'been' && p.city && !cities.has(k))
      cities.set(k, { c, city: p.city, lat: p.lat, lng: p.lng });
  }
  for (const c of been.keys()) want.delete(c);
  const countries = [...been]
    .map(([c, n]) => ({ c, n, cities: [...cities.values()].filter((x) => x.c === c).length }))
    .sort((a, b) => b.n - a.n || countryName(a.c).localeCompare(countryName(b.c), LANG));
  return { been, want, cities, countries };
}

function mapHTML(t) {
  const names = t.countries.map((x) => countryName(x.c)).join(', ') || T('ninguno', 'none');
  const label =
    T('Mapa del mundo con los países visitados: ', 'World map with the countries visited: ') + names;
  return `<div id="wmap" class="wmap" role="img" aria-label="${esc(label)}"></div>
    <p class="legend"><i class="lg been"></i>${T('Has estado', 'Been there')}<i class="lg want"></i>${T('Tienes sitios pendientes', 'Places to visit')}<i class="lg dot"></i>${T('Ciudades', 'Cities')}</p>`;
}

function beenHTML(t) {
  if (!t.countries.length)
    return `<p class="hint">${T('Cuando marques sitios como «Ya he ido», sus países se colorearán aquí.', 'When you mark places as “Been there”, their countries will be coloured here.')}</p>`;
  const row = (x) => {
    const cities = x.cities
      ? ' · ' + x.cities + ' ' + plural(x.cities, ['ciudad', 'ciudades', 'city', 'cities'])
      : '';
    return `<li><button data-cc="${x.c}"><span class="e">${flag(x.c)}</span>${esc(countryName(x.c))}<small>${nPlaces(x.n)}${cities}</small></button></li>`;
  };
  return `<h3>${T('Donde has estado', 'Where you have been')}</h3><ul class="clist wl">${t.countries.map(row).join('')}</ul>`;
}

function wantHTML(t) {
  if (!t.want.size) return '';
  const chips = [...t.want]
    .sort((a, b) => b[1] - a[1])
    .map(
      ([c, n]) =>
        `<button class="chip" data-cc="${c}">${flag(c)} ${esc(countryName(c))} <small>${n}</small></button>`,
    );
  return `<h3>${T('Por descubrir', 'To discover')} <small>${T('países con sitios pendientes', 'countries with places to visit')}</small></h3><div class="chips">${chips.join('')}</div>`;
}

function worldHTML(t, world) {
  const missing = D.places.some((p) => !countryOf(p, world));
  return `<h2>${T('Tu mapa recorrido', 'Your travel map')}</h2>
    <div class="kpis">${tile(t.been.size, plural(t.been.size, ['país', 'países', 'country', 'countries']))}${tile(t.cities.size, plural(t.cities.size, ['ciudad', 'ciudades', 'city', 'cities']))}${tile(t.want.size, T('por descubrir', 'to discover'))}</div>
    ${world ? mapHTML(t) : `<p class="hint">${T('No he podido cargar el mapa del mundo (¿sin conexión?). Aquí tienes la lista.', 'I could not load the world map (offline?). Here is the list.')}</p>`}
    ${beenHTML(t)}
    ${wantHTML(t)}
    ${missing ? `<p class="hint">${T('Algunos sitios no cuentan porque no sé en qué país están: ponles el país o la ubicación.', 'Some places do not count because I do not know their country: add the country or the location.')}</p>` : ''}`;
}

// A country opens the list with only its places (by the country name they have written).
function showCountry(code, world) {
  const named = D.places.find((p) => countryOf(p, world) === code && p.country);
  if (!named)
    return toast(
      T('Esos sitios no tienen el país escrito', 'Those places do not have the country written down'),
    );
  U.zone = 'country:' + named.country;
  closeSheet();
  setView('list');
  renderAll();
}

const cssVar = (k) => getComputedStyle(document.documentElement).getPropertyValue(k).trim();

function countryStyle(t, colours) {
  return (f) => {
    const been = t.been.has(f.properties.c),
      want = t.want.has(f.properties.c),
      on = been || want;
    return {
      weight: 0.6,
      color: on ? colours.acc : colours.line,
      opacity: on ? 0.9 : 0.35,
      fillColor: on ? colours.acc : colours.bg,
      fillOpacity: been ? 0.85 : want ? 0.25 : 1,
    };
  };
}

function drawMap(t, world) {
  const colours = { acc: cssVar('--acc'), bg: cssVar('--bg'), ink: cssVar('--ink'), line: cssVar('--mut') };
  const m = L.map('wmap', {
    zoomControl: false,
    attributionControl: true,
    minZoom: 1,
    maxZoom: 7,
    worldCopyJump: false,
    maxBounds: [
      [-85, -200],
      [85, 200],
    ],
  }).setView([25, 10], 1);
  onSheetClose(() => m.remove());
  m.attributionControl.setPrefix(false).addAttribution('Natural Earth');
  const features = Object.entries(world).map(([c, coordinates]) => ({
    type: 'Feature',
    properties: { c },
    geometry: { type: 'MultiPolygon', coordinates },
  }));
  L.geoJSON(
    { type: 'FeatureCollection', features },
    { interactive: false, style: countryStyle(t, colours) },
  ).addTo(m);
  const dot = {
    radius: 4,
    weight: 1.5,
    color: colours.bg,
    fillColor: colours.ink,
    fillOpacity: 1,
    interactive: false,
  };
  for (const x of t.cities.values()) if (x.lat != null) L.circleMarker([x.lat, x.lng], dot).addTo(m);
  const pts = D.places.filter((p) => p.status === 'been' && p.lat != null).map((p) => [p.lat, p.lng]);
  const fit = () => {
    m.invalidateSize();
    if (pts.length) m.fitBounds(pts, { padding: [30, 30], maxZoom: 4 });
    else m.setView([25, 10], 1);
  };
  fit();
  setTimeout(fit, 320); // again once the sheet has finished opening
}

export async function openWorld() {
  openSheet(
    `<h2>${T('Tu mapa recorrido', 'Your travel map')}</h2><p class="sub">${T('Cargando el mapa…', 'Loading the map…')}</p>`,
  );
  const world = await loadWorld().catch(() => null); // offline: the list only
  if (!$('#sheet').classList.contains('on')) return; // closed while it loaded
  const t = tally(world);
  openSheet(worldHTML(t, world));
  for (const b of $('#sheet').querySelectorAll('[data-cc]'))
    b.onclick = () => showCountry(b.dataset.cc, world);
  if (world) drawMap(t, world);
}
