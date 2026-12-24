/*
 * Opening hours. A small reader for the common forms of OpenStreetMap's opening_hours
 * ("Mo-Fr 09:00-14:00,17:00-20:00; Su off", "24/7", times past midnight). Anything fancier
 * (months, holidays, sunrise…) gives null, and the app shows the text as it is.
 */
import { EN, T } from './i18n.js';

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const DAY_NAMES = EN
  ? ['on Monday', 'on Tuesday', 'on Wednesday', 'on Thursday', 'on Friday', 'on Saturday', 'on Sunday']
  : ['el lunes', 'el martes', 'el miércoles', 'el jueves', 'el viernes', 'el sábado', 'el domingo'];
const DAY = '(?:Mo|Tu|We|Th|Fr|Sa|Su)';
const DAY_RANGE = `${DAY}(?:-${DAY})?`;
// "Mo-Fr,Su 09:00-14:00": the days (optional, then every day) and what follows them.
const RULE = new RegExp(`^(${DAY_RANGE}(?:,${DAY_RANGE})*)?(?:,PH)?\\s*(.*)$`);
const DAY_MINUTES = 1440;

const minutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
const pad = (n) => String(n).padStart(2, '0');
const clock = (mins) => `${pad(Math.floor((mins % DAY_MINUTES) / 60))}:${pad(mins % 60)}`;

/** Day numbers (0 = Monday) named by a list like "Mo-Fr,Su"; every day when there is none. */
function daysOf(list) {
  if (!list) return DAYS.map((_, i) => i);
  const days = new Set();
  for (const part of list.split(',')) {
    const [from, to = from] = part.split('-').map((d) => DAYS.indexOf(d));
    for (let i = from; ; i = (i + 1) % 7) {
      days.add(i);
      if (i === to) break;
    }
  }
  return [...days];
}

/** [[from, to], …] in minutes for "09:00-14:00,17:00-02:00" or "off"; null if unreadable. */
function spansOf(text) {
  if (/^(off|closed)$/i.test(text)) return [];
  const spans = [];
  for (const part of text.split(',')) {
    const x = part.trim().match(/^(\d\d?:\d\d)-(\d\d?:\d\d)\+?$/);
    if (!x) return null;
    const from = minutes(x[1]),
      to = minutes(x[2]);
    spans.push([from, to <= from ? to + DAY_MINUTES : to]); // ends after midnight
  }
  return spans;
}

/** The week, Monday first, as lists of open spans in minutes; null if unknown or unreadable. */
export function parseHours(text) {
  const hours = (text || '').trim();
  if (!hours) return null;
  if (hours === '24/7') return DAYS.map(() => [[0, DAY_MINUTES]]);
  const week = DAYS.map(() => null);
  for (const part of hours.split(';')) {
    const rule = part.trim();
    if (!rule || /^PH\b/.test(rule)) continue; // public holidays: ignored
    const m = rule.match(RULE);
    const spans = m && spansOf(m[2].trim());
    if (!spans) return null;
    for (const d of daysOf(m[1])) week[d] = spans; // later rules win, as in OSM
  }
  return week.some(Boolean) ? week.map((spans) => spans || []) : null;
}

/** The span open at minute `m` of day `d`, counting yesterday's spans that end after midnight. */
function openSpan(week, d, m) {
  const inside = ([from, to]) => from <= m && m < to;
  const yesterday = week[(d + 6) % 7].map(([from, to]) => [from - DAY_MINUTES, to - DAY_MINUTES]);
  return week[d].find(inside) || yesterday.find(inside);
}

/** When it next opens after minute `m` of day `d`: { inDays, at } (minutes), or null if never. */
function nextOpening(week, d, m) {
  const later = week[d].filter(([from]) => from > m).map(([from]) => from);
  if (later.length) return { inDays: 0, at: Math.min(...later) };
  for (let k = 1; k <= 7; k++) {
    const spans = week[(d + k) % 7];
    if (spans.length) return { inDays: k, at: Math.min(...spans.map(([from]) => from)) };
  }
  return null;
}

/** { open, text } for a place at the given moment, or null when its hours are unknown. */
export function openState(place, now = new Date()) {
  const week = parseHours(place.hours);
  if (!week) return null;
  const d = (now.getDay() + 6) % 7,
    m = now.getHours() * 60 + now.getMinutes();
  const span = openSpan(week, d, m);
  if (span) {
    const allDay = span[1] - span[0] >= DAY_MINUTES;
    const text = allDay
      ? T('Abierto 24 horas', 'Open 24 hours')
      : T('Abierto · cierra a las ', 'Open · closes at ') + clock(span[1]);
    return { open: true, text };
  }
  const next = nextOpening(week, d, m);
  if (!next) return { open: false, text: T('Cerrado', 'Closed') };
  if (!next.inDays)
    return { open: false, text: T('Cerrado · abre a las ', 'Closed · opens at ') + clock(next.at) };
  const day = next.inDays === 1 ? T('mañana', 'tomorrow') : DAY_NAMES[(d + next.inDays) % 7];
  return {
    open: false,
    text: T('Cerrado · abre ', 'Closed · opens ') + day + T(' a las ', ' at ') + clock(next.at),
  };
}
