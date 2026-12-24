/** Small pieces of HTML used on several screens. Every value from data goes through esc(). */

/** A place's cover: its photo, or an illustration made from its type's emoji and colour. */
import { col, esc } from '../core/dom.js';
import { T } from '../core/i18n.js';
import { dateRange, evState } from '../core/places.js';
import { emo } from '../core/store.js';

export const hero = (c, photo, cls = '') =>
  photo
    ? `<div class="hero ${cls}"><img src="${esc(photo)}" alt=""></div>`
    : `<div class="hero art ${cls}" data-tint="${col(c.color)}"><span>${esc(emo(c))}</span></div>`;

/** Five stars, the first n filled; or "no rating". */
export function starsHTML(n) {
  if (!n) return `<span class="nostar">${T('Sin nota', 'No rating')}</span>`;
  const stars = [1, 2, 3, 4, 5].map((i) => `<i class="${i <= n ? 'f' : ''}">★</i>`).join('');
  return `<span class="stars" aria-label="${n} ${T('de', 'of')} 5">${stars}</span>`;
}

/** The "on until…" badge of a place with dates; with `big`, its dates too. */
export function evHTML(p, big) {
  const e = evState(p);
  if (!e) return '';
  const cls = ['ev', big && 'big', e.soon && 'soon', e.ended && 'end'].filter(Boolean).join(' ');
  const dates = big ? ` <small>${esc(dateRange(p))}</small>` : '';
  return `<span class="${cls}">⏳ ${esc(e.text)}${dates}</span>`;
}

/** A toggle button in a row of chips. `attr` is the data attribute that says what it stands for. */
export const chip = (on, attr, label) =>
  `<button type="button" class="chip${on ? ' on' : ''}" ${attr} aria-pressed="${on}">${label}</button>`;

// What the markup asks for with data attributes, set through the CSSOM: the Content Security
// Policy does not allow style="" attributes. data-tint: a colour (--c); data-width and
// data-height: a share of the parent, in %.
const PAINT = {
  tint: (el, v) => el.style.setProperty('--c', v),
  width: (el, v) => (el.style.width = `${+v}%`),
  height: (el, v) => (el.style.height = `${+v}%`),
};
const PAINTED = Object.keys(PAINT)
  .map((k) => `[data-${k}]`)
  .join(',');

function paint(root) {
  const els = root.matches(PAINTED)
    ? [root, ...root.querySelectorAll(PAINTED)]
    : root.querySelectorAll(PAINTED);
  for (const el of els) for (const k in PAINT) if (el.dataset[k] !== undefined) PAINT[k](el, el.dataset[k]);
}

/** Paints what is on the page now and everything added later (sheets, list, map pins). */
export function watchPaint(root = document.body) {
  paint(root);
  new MutationObserver((changes) => {
    for (const change of changes)
      for (const node of change.addedNodes) if (node.nodeType === Node.ELEMENT_NODE) paint(node);
  }).observe(root, { childList: true, subtree: true });
}
