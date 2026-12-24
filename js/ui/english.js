/** index.html is written in Spanish; in English, its fixed texts are replaced when the app starts. */
import { EN } from '../core/i18n.js';

const ATTRIBUTES = [
  ['#setBtn', 'aria-label', 'Settings, types and backup'],
  ['#pickBtn', 'aria-label', 'Where shall we go today?'],
  ['#pickBtn', 'title', 'Where shall we go today?'],
  ['#plansBtn', 'aria-label', 'Plans and shared lists'],
  ['#planChip', 'aria-label', 'Leave the plan or list'],
  ['#plansBtn', 'title', 'Plans and shared lists'],
  ['#q', 'placeholder', 'Search place, area, note…'],
  ['#q', 'aria-label', 'Search'],
  ['#zoneSel', 'aria-label', 'City, region or country'],
  ['#side', 'aria-label', 'Place types'],
  ['#sideClose', 'aria-label', 'Fold the types bar'],
  ['#sideOpen', 'aria-label', 'Unfold the types bar'],
  ['#locBtn', 'aria-label', 'Centre on my location'],
  ['#statusSel', 'aria-label', 'Status'],
  ['#sortSel', 'aria-label', 'Sort'],
  ['#shareBtn', 'aria-label', 'Share these places'],
  ['#shareBtn', 'title', 'Share these places'],
  ['#addBtn', 'aria-label', 'Add place'],
];
const TEXTS = [
  ['#side h3', 'Types'],
  ['#statsBtn', '📊 Stats'],
  ['#nearBtn', '🎯 To visit nearby'],
  ['#pickBar span', 'Tap the map where the place is'],
  ['#pickCancel', 'Cancel'],
];
// Options and buttons, by their value.
const CHOICES = [
  ['#statusSel option', 'value', { all: 'All', want: 'To visit', been: 'Been there' }],
  [
    '#sortSel option',
    'value',
    {
      recent: 'Recent',
      near: 'Near me',
      rating: 'Best rated',
      name: 'A–Z',
      city: 'By city',
      cat: 'By type',
      who: 'By person',
    },
  ],
  ['.seg button', 'data-view', { map: 'Map', list: 'List', album: 'Album' }],
];

export function translateStatic() {
  if (!EN) return;
  for (const [q, attr, value] of ATTRIBUTES) document.querySelector(q)?.setAttribute(attr, value);
  for (const [q, text] of TEXTS) {
    const e = document.querySelector(q);
    if (e) e.textContent = text;
  }
  for (const [q, key, names] of CHOICES)
    for (const e of document.querySelectorAll(q)) e.textContent = names[e.getAttribute(key)] || e.textContent;
}
