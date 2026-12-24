/** The main map (Leaflet), its pins, and picking a place's position on it. */
import { $, col, esc } from '../core/dom.js';
import { filtered } from '../core/filters.js';
import { T } from '../core/i18n.js';
import { plan, planPlaces } from '../core/plans.js';
import { me } from '../core/position.js';
import { cat, emo, saveUI, U } from '../core/store.js';
import { renderSoon } from './calendar.js';
import { openDetail } from './detail.js';
import { autoFill, draft } from './draft.js';
import { openForm } from './form.js';
import { openSPlace } from './shared-place.js';
import { closeSheet } from './sheet.js';
import { setView } from './views.js';
import { slist, slPlaces } from '../cloud/shared.js';

let picking = false;

export const map = L.map('map', { zoomControl: false }).setView([37.9922, -1.1307], 13);

/*
 * Basemap: OpenFreeMap vector styles (free, no API key) rendered by MapLibre GL.
 *   soft  = Positron recoloured with warm land, blue water and green parks (default)
 *   gray  = plain Positron
 *   color = Liberty, a fuller-colour style
 * Falls back to standard OpenStreetMap raster tiles if the libraries are unavailable.
 * Dark mode is a CSS filter on either layer.
 */
export const MAP_STYLES = {
  soft: [T('Suave', 'Soft'), 'positron'],
  gray: [T('Gris', 'Grey'), 'positron'],
  color: [T('Colorido', 'Colourful'), 'liberty'],
};
if (!MAP_STYLES[U.mapStyle]) U.mapStyle = 'soft';
const styleUrl = () => 'https://tiles.openfreemap.org/styles/' + MAP_STYLES[U.mapStyle][1];
const ATTRIBUTION =
  '<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

// The soft style's colours, by words in the layer ids, so it keeps working if the style adds or
// renames a few. The first rule that matches a layer decides; a layer of another type is left as it is.
const SOFT = [
  [/water|ocean|river|lake|sea/, { fill: '#bcd9ee', line: '#bcd9ee' }],
  [/park|wood|forest|grass|wetland|nature|garden|scrub|landcover/, { fill: '#d8e9cc' }],
  [/building/, { fill: '#ebe4d8' }],
  [/landuse|residential/, { fill: '#f1ebe0' }],
  [/sand|beach/, { fill: '#f3e6c4' }],
];
function softColour(layer) {
  if (layer.type === 'background') return ['background-color', '#f6f2ea'];
  const colour = SOFT.find(([words]) => words.test(layer.id))?.[1][layer.type];
  return colour ? [`${layer.type}-color`, colour] : null;
}

function tint(gl) {
  if (U.mapStyle !== 'soft') return;
  for (const layer of gl.getStyle().layers) {
    const paint = softColour(layer);
    if (!paint) continue;
    try {
      gl.setPaintProperty(layer.id, ...paint);
    } catch {
      // A layer that refuses the colour keeps the style's own.
    }
  }
}

/** The vector basemap, or null if MapLibre is not available (then the raster tiles are used). */
function vectorBasemap() {
  if (!window.maplibregl || !L.maplibreGL) return null;
  try {
    const layer = L.maplibreGL({ style: styleUrl(), attribution: ATTRIBUTION }).addTo(map);
    const gl = layer.getMaplibreMap();
    gl.on('style.load', () => tint(gl));
    return gl;
  } catch {
    return null; // e.g. no WebGL
  }
}
const gl = vectorBasemap();
if (!gl)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    className: 'osm-tiles',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);

export function setMapStyle(style) {
  U.mapStyle = style;
  saveUI();
  if (!gl) return;
  try {
    gl.setStyle(styleUrl(), { diff: false });
  } catch {
    // The style could not load (offline): the map keeps the one it has, and the choice is saved.
  }
}

// Recompute the map size when the layout changes (rotation, Split View on iPad, etc.)
addEventListener('resize', () => map.invalidateSize());
addEventListener('load', () => map.invalidateSize());

const layer = L.layerGroup().addTo(map);
let meMarker = null;

// With a plan open on the map (U.plan), only its places show, numbered and joined in order.
// With a shared list open on the map (U.slist), only its places show, with the type each person gave them.
const openPlan = () => (U.plan ? plan(U.plan) : null);
export const inShared = () => !openPlan() && !!(U.slist && slist(U.slist));
function onMap() {
  if (openPlan()) return planPlaces(openPlan());
  return inShared() ? slPlaces(U.slist) : filtered();
}

const pin = (p, html, open) =>
  L.marker([p.lat, p.lng], {
    title: p.name,
    icon: L.divIcon({ className: '', html, iconSize: [36, 40], iconAnchor: [18, 40] }),
  })
    .on('click', open)
    .addTo(layer);

const sharedPin = (sp) =>
  pin(sp, `<div class="pin" data-tint="${col(sp.color)}"><span>${esc(sp.emoji || '📍')}</span></div>`, () =>
    openSPlace(U.slist, sp.id),
  );

function placePin(p, i, numbered) {
  const c = cat(p.cat);
  const cls = ['pin', p.status === 'been' && 'been', numbered && 'num'].filter(Boolean).join(' ');
  const label = numbered ? i + 1 : esc(emo(c));
  return pin(p, `<div class="${cls}" data-tint="${col(c.color)}"><span>${label}</span></div>`, () =>
    openDetail(p.id),
  );
}

// The chip over the map that says which plan or list is open (and closes it).
function renderPlanChip(l) {
  const chip = $('#planChip');
  const list = !l && inShared() ? slist(U.slist) : null;
  chip.hidden = !l && !list;
  if (l || list)
    chip.innerHTML = `${l ? '🗓️' : '👯'} <span>${esc((l || list).name)}</span> <b aria-hidden="true">×</b>`;
}

export function renderMap() {
  layer.clearLayers();
  const l = openPlan(),
    places = onMap().filter((p) => p.lat != null);
  if (inShared()) places.forEach(sharedPin);
  else places.forEach((p, i) => placePin(p, i, !!l));
  if (l && places.length > 1)
    L.polyline(
      places.map((p) => [p.lat, p.lng]),
      { color: '#E84C88', weight: 3, opacity: 0.8, dashArray: '6 8' },
    ).addTo(layer);
  renderPlanChip(l);
  renderSoon();
}

export function fitAll() {
  const pts = onMap()
    .filter((p) => p.lat != null)
    .map((p) => [p.lat, p.lng]);
  if (pts.length) map.fitBounds(pts, { padding: [50, 50], maxZoom: 15 });
}
export function drawMe() {
  if (!me) return;
  if (meMarker) meMarker.setLatLng([me.lat, me.lng]);
  else
    meMarker = L.marker([me.lat, me.lng], {
      interactive: false,
      icon: L.divIcon({
        className: '',
        html: '<div class="me"></div>',
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      }),
    }).addTo(map);
}
/** Where searches look first: where you are, or else the middle of the map. */
export function bias() {
  if (me) return me;
  const c = map.getCenter();
  return { lat: c.lat, lng: c.lng };
}
map.on('click', (e) => {
  if (!picking || !draft) return;
  draft.lat = +e.latlng.lat.toFixed(6);
  draft.lng = +e.latlng.lng.toFixed(6);
  endPick();
  openForm();
  autoFill();
});
export function startPick() {
  picking = true;
  closeSheet();
  setView('map');
  $('#pickBar').hidden = false;
  if (draft.lat != null) map.setView([draft.lat, draft.lng], 17);
}
export function endPick() {
  picking = false;
  $('#pickBar').hidden = true;
}
