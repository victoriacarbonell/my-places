/** Places with dates: the "ends soon" notice, and calendar events (.ics) for places and plans. */
import { $, download, esc, toast, today } from '../core/dom.js';
import { LANG, T } from '../core/i18n.js';
import { dayOf, daysTo, endingSoon, evState, shortDay } from '../core/places.js';
import { planPlaces, planRoute } from '../core/plans.js';
import { cat, U } from '../core/store.js';
import { normName } from '../core/text.js';
import { gmapsUrl, openDetail } from './detail.js';
import { openSheet } from './sheet.js';
import { card } from './views.js';

export function renderSoon() {
  const c = $('#soonChip');
  if (!c) return;
  const a = endingSoon();
  const show = a.length > 0 && U.soonOff !== today() && U.view === 'map' && !U.plan && !U.slist;
  c.hidden = !show;
  if (!show) return;
  c.innerHTML = `⏳ <span>${a.length === 1 ? esc(a[0].name) + ' · ' + esc(evState(a[0]).text.toLowerCase()) : T(`${a.length} sitios pendientes acaban pronto`, `${a.length} places to visit end soon`)}</span> <b data-x="1" role="button" aria-label="${T('Ocultar hasta mañana', 'Hide until tomorrow')}">×</b>`;
}
export function openSoon() {
  const a = endingSoon();
  if (!a.length) return;
  openSheet(
    `<h2>${T('Acaban pronto', 'Ending soon')}</h2><p class="sub">${T('Sitios pendientes que terminan en los próximos 7 días.', 'Places to visit that end in the next 7 days.')}</p><ul class="cards" id="so-list">${a.map(card).join('')}</ul>`,
  );
  $('#so-list').onclick = (e) => {
    const b = e.target.closest('[data-id]');
    if (b) openDetail(b.dataset.id);
  };
}
// Calendar files (.ics). The reminder is a real calendar alarm, so it shows up even if the app is closed.
const icsEsc = (s) =>
  String(s || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
function icsFold(line) {
  const enc = new TextEncoder(),
    parts = [];
  let cur = '',
    n = 0,
    max = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (n + b > max) {
      parts.push(cur);
      cur = '';
      n = 0;
      max = 74;
    }
    cur += ch;
    n += b;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}
const icsDay = (d, k = 0) => {
  const x = dayOf(d);
  x.setDate(x.getDate() + k);
  return x.getFullYear() + String(x.getMonth() + 1).padStart(2, '0') + String(x.getDate()).padStart(2, '0');
};
const icsUTC = (t) => t.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
function icsText(ev) {
  const L = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mis sitios//' + LANG.toUpperCase(),
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:' + ev.uid + '@mis-sitios',
    'DTSTAMP:' + icsUTC(new Date()),
    'DTSTART;VALUE=DATE:' + icsDay(ev.start),
    'DTEND;VALUE=DATE:' + icsDay(ev.end, 1),
    'SUMMARY:' + icsEsc(ev.title),
    'TRANSP:TRANSPARENT',
  ];
  if (ev.loc) L.push('LOCATION:' + icsEsc(ev.loc));
  if (ev.geo) L.push('GEO:' + ev.geo.lat + ';' + ev.geo.lng);
  if (ev.desc) L.push('DESCRIPTION:' + icsEsc(ev.desc));
  if (ev.url) L.push('URL:' + ev.url.replace(/[\r\n]/g, ''));
  if (ev.alarm && ev.alarm > new Date())
    L.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'DESCRIPTION:' + icsEsc(ev.alarmText || ev.title),
      'TRIGGER;VALUE=DATE-TIME:' + icsUTC(ev.alarm),
      'END:VALARM',
    );
  L.push('END:VEVENT', 'END:VCALENDAR');
  return L.map(icsFold).join('\r\n') + '\r\n';
}
const fileName = (s) => normName(s).replace(/ /g, '-').slice(0, 40) || 'mis-sitios';
export function icsPlace(p) {
  const start = p.starts && daysTo(p.starts) > 0 ? p.starts : today(),
    end = p.ends || p.starts || start;
  // Reminder: two days before the end at 10:00, or the day it starts if it has no end.
  const al = p.ends
    ? ((d) => (d.setDate(d.getDate() - 2), d.setHours(10, 0, 0, 0), d))(dayOf(p.ends))
    : p.starts
      ? ((d) => (d.setHours(10, 0, 0, 0), d))(dayOf(p.starts))
      : null;
  const where = [p.address, p.city].filter(Boolean).join(', ');
  download(
    fileName(p.name) + '.ics',
    icsText({
      uid: p.id,
      title: p.name,
      start,
      end,
      loc: where || p.name,
      geo: p.lat != null ? { lat: p.lat, lng: p.lng } : null,
      url: gmapsUrl(p),
      desc: [
        cat(p.cat).name + (p.ends ? ' · ' + T('hasta el ', 'until ') + shortDay(p.ends) : ''),
        p.dishes ? T('Qué pedir: ', 'What to order: ') + p.dishes : '',
        p.notes,
        gmapsUrl(p),
      ]
        .filter(Boolean)
        .join('\n'),
      alarm: al,
      alarmText: p.ends
        ? T(`«${p.name}» acaba en 2 días`, `“${p.name}” ends in 2 days`)
        : T(`«${p.name}» empieza hoy`, `“${p.name}” starts today`),
    }),
    'text/calendar',
  );
  toast(T('Abre el archivo para añadirlo a tu calendario', 'Open the file to add it to your calendar'), 4000);
}
export function icsPlan(l) {
  const a = planPlaces(l),
    route = planRoute(a),
    al = ((d) => (d.setDate(d.getDate() - 1), d.setHours(20, 0, 0, 0), d))(dayOf(l.date));
  download(
    fileName(l.name) + '.ics',
    icsText({
      uid: l.id,
      title: '🗓️ ' + l.name,
      start: l.date,
      end: l.date,
      loc: a[0] ? [a[0].name, a[0].address, a[0].city].filter(Boolean).join(', ') : '',
      url: route,
      desc:
        a
          .map(
            (p, i) =>
              `${i + 1}. ${p.name}${p.address || p.city ? ' — ' + [p.address, p.city].filter(Boolean).join(', ') : ''}`,
          )
          .join('\n') + (route ? '\n\n' + T('Ruta: ', 'Route: ') + route : ''),
      alarm: al,
      alarmText: T(`Mañana: ${l.name}`, `Tomorrow: ${l.name}`),
    }),
    'text/calendar',
  );
  toast(T('Abre el archivo para añadirlo a tu calendario', 'Open the file to add it to your calendar'), 4000);
}
