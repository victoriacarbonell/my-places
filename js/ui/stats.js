/** "Tus estadísticas": totals, visits per month, favourite types and cities, and who recommends best. */

// Horizontal bars: label, bar (length = value / max) and the value as text. Colour only marks identity.
import { $, col, esc } from '../core/dom.js';
import { EN, LOC, T } from '../core/i18n.js';
import { D, emo, people } from '../core/store.js';
import { openSheet } from './sheet.js';
import { openWorld } from './world.js';

function hbars(rows) {
  const max = rows[0].v;
  const row = (r) => {
    const bar = `<i style="width:${Math.max(2, (r.v / max) * 100)}%;--c:${r.c ? col(r.c) : 'var(--acc)'}"></i>`;
    return `<li title="${esc(r.label)}: ${r.v}"><span class="hl">${r.pre ? esc(r.pre) + ' ' : ''}${esc(r.label)}</span><span class="ht">${bar}</span><b>${r.v}</b></li>`;
  };
  return `<ul class="hb">${rows.map(row).join('')}</ul>`;
}

const plural = (n, [es1, es, en1, en]) => (n === 1 ? T(es1, en1) : T(es, en));
const tile = (value, label) => `<div class="kpi"><b>${value}</b><span>${label}</span></div>`;

function totalsHTML(places, been) {
  const want = places.length - been.length,
    photos = places.reduce((t, p) => t + (p.photos || []).length, 0),
    rated = places.filter((p) => p.rating);
  const avg = rated.length
    ? (rated.reduce((t, p) => t + p.rating, 0) / rated.length).toFixed(1).replace('.', EN ? '.' : ',') + ' ★'
    : '–';
  const share = ` <small>${Math.round((been.length / places.length) * 100)}%</small>`;
  return `<div class="kpis">${[
    tile(places.length, plural(places.length, ['sitio', 'sitios', 'place', 'places'])),
    tile(been.length + share, plural(been.length, ['visitado', 'visitados', 'visited', 'visited'])),
    tile(want, plural(want, ['pendiente', 'pendientes', 'to visit', 'to visit'])),
    tile(photos, plural(photos, ['foto', 'fotos', 'photo', 'photos'])),
    tile(avg, T('nota media', 'average rating')),
    tile(D.plans.length, plural(D.plans.length, ['plan', 'planes', 'plan', 'plans'])),
  ].join('')}</div>`;
}

/** Visits in each of the last 12 months, oldest first. */
function visitsByMonth(been, now = new Date()) {
  const months = [...Array(12)].map((_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    return { k: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'), d, v: 0 };
  });
  for (const p of been) {
    const m = months.find((x) => p.visited?.startsWith(x.k));
    if (m) m.v++;
  }
  return months;
}

function visitsHTML(been) {
  const title = `<h3>${T('Visitas en los últimos 12 meses', 'Visits in the last 12 months')}</h3>`;
  if (!been.some((p) => p.visited))
    return `${title}<p class="hint">${T('Cuando marques sitios como «Ya he ido», verás aquí tus visitas por mes.', 'When you mark places as “Been there”, your visits per month will show here.')}</p>`;
  const months = visitsByMonth(been),
    max = Math.max(1, ...months.map((m) => m.v)),
    top = months.reduce((a, m) => (m.v > a.v ? m : a), months[0]);
  const short = (m) => m.d.toLocaleDateString(LOC, { month: 'short' }).replace('.', ''),
    full = (m) => m.d.toLocaleDateString(LOC, { month: 'long', year: 'numeric' });
  const column = (m) =>
    `<div class="vc" title="${esc(full(m))}: ${m.v}"><span class="vv">${m === top && m.v ? m.v : ''}</span><i style="height:${(m.v / max) * 100}%"></i><small>${esc(short(m))}</small></div>`;
  const label = esc(months.map((m) => full(m) + ': ' + m.v).join(', '));
  return `${title}<div class="vb" role="img" aria-label="${label}">${months.map(column).join('')}</div>
    <details class="tbl"><summary>${T('Ver como tabla', 'Show as a table')}</summary><table>${months.map((m) => `<tr><td>${esc(full(m))}</td><td>${m.v}</td></tr>`).join('')}</table></details>`;
}

const top = (rows, n) =>
  rows
    .filter((r) => r.v)
    .sort((a, b) => b.v - a.v)
    .slice(0, n);

// Types by places visited, cities by places saved.
function favouritesHTML(places, been) {
  const types = top(
    D.cats.map((c) => ({
      label: c.name,
      pre: emo(c),
      c: c.color,
      v: been.filter((p) => p.cat === c.id).length,
    })),
    6,
  );
  const count = new Map();
  for (const p of places) if (p.city) count.set(p.city, (count.get(p.city) || 0) + 1);
  const cities = top(
    [...count].map(([label, v]) => ({ label, v })),
    5,
  );
  return (
    (types.length
      ? `<h3>${T('Tus tipos favoritos', 'Your favourite types')} <small>${T('por sitios visitados', 'by places visited')}</small></h3>${hbars(types)}`
      : '') +
    (cities.length
      ? `<h3>${T('Ciudades con más sitios', 'Cities with most places')}</h3>${hbars(cities)}`
      : '')
  );
}

// Who recommends best: of their places you have been to, how many you would go back to.
function recommenders(places) {
  const score = (r) => r.yes - r.no;
  return people()
    .map((name) => {
      const theirs = places.filter((p) => (p.who || '').trim() === name),
        been = theirs.filter((p) => p.status === 'been');
      const yes = been.filter((p) => p.again === 'yes').length,
        no = been.filter((p) => p.again === 'no').length;
      return { name, total: theirs.length, been: been.length, yes, no };
    })
    .sort((a, b) => score(b) - score(a) || b.been - a.been || b.total - a.total)
    .slice(0, 8);
}

function recommendersHTML(places) {
  const rows = recommenders(places);
  if (!rows.length) return '';
  const row = (r) =>
    `<tr><td>${esc(r.name)}</td><td>${r.total}</td><td>${r.been}</td><td>${r.yes || r.no ? `👍 ${r.yes} · 👎 ${r.no}` : '–'}</td></tr>`;
  return `<h3>${T('Quién te recomienda mejor', 'Who recommends best')}</h3>
    <table class="ppl"><thead><tr><th>${T('Persona', 'Person')}</th><th>${T('Sitios', 'Places')}</th><th>${T('Visitados', 'Visited')}</th><th>${T('¿Repetirías?', 'Go back?')}</th></tr></thead>
    <tbody>${rows.map(row).join('')}</tbody></table>
    <p class="hint">${T('Ordenado por los sitios a los que repetirías.', 'Sorted by the places you would go back to.')}</p>`;
}

function statsHTML() {
  const places = D.places;
  if (!places.length)
    return `<p class="hint">${T('Guarda tus primeros sitios y aquí verás tus números.', 'Save your first places and your numbers will show here.')}</p>`;
  const been = places.filter((p) => p.status === 'been');
  return (
    totalsHTML(places, been) + visitsHTML(been) + favouritesHTML(places, been) + recommendersHTML(places)
  );
}

export function openStats() {
  openSheet(`<h2>${T('Tus estadísticas', 'Your stats')}</h2>
    <button class="btn wide" id="st-world" style="margin-top:8px">🗺️ ${T('Tu mapa recorrido: países y ciudades', 'Your travel map: countries and cities')}</button>
    ${statsHTML()}`);
  $('#st-world').onclick = openWorld;
}
