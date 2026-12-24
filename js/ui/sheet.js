/*
 * The bottom sheet, where every screen other than the map, list and album opens, and small helpers
 * for wiring what is drawn in it.
 */
import { $ } from '../core/dom.js';

let armed = null;
/** Asks for a second tap before something that cannot be undone: true on the second tap. */
export function confirmTap(key) {
  if (armed === key) return true;
  armed = key;
  return false;
}

// Something to undo when the sheet's content is replaced (e.g. a map drawn inside it).
let onClose = null;
export const onSheetClose = (undo) => {
  onClose = undo;
};

/** Shows `html` in the sheet. With `keepScroll`, it stays where it was (redrawing the same screen). */
export function openSheet(html, keepScroll) {
  onClose?.();
  onClose = null;
  const s = $('#sheet'),
    y = s.scrollTop;
  s.dataset.pid = '';
  s.innerHTML = '<div class="grab"></div>' + html;
  const h = s.querySelector('h1,h2');
  if (h) {
    h.id ||= 'sheet-title';
    s.setAttribute('aria-labelledby', h.id);
  } else s.removeAttribute('aria-labelledby');
  s.scrollTop = keepScroll ? y : 0;
  s.classList.add('on');
  $('#back').classList.add('on');
  armed = null;
}

export function closeSheet() {
  $('#sheet').classList.remove('on');
  $('#back').classList.remove('on');
}

/** Whether the sheet is open on the screen that has the element with this id. */
export const onSheet = (id) => $('#sheet').classList.contains('on') && !!$('#' + id);

/** Runs `action` when Enter is pressed in `input` (as a button next to it would). */
export function onEnter(input, action) {
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    action();
  });
}

/** The text typed in `input`, trimmed; if there is none, puts the cursor there and gives ''. */
export function typed(input) {
  const v = input.value.trim();
  if (!v) input.focus();
  return v;
}

/** For a link drawn as an action (href="#"): runs `action` instead of following it. Skips a missing one. */
export function onLink(q, action) {
  const a = $(q);
  if (!a) return;
  a.onclick = (e) => {
    e.preventDefault();
    action();
  };
}
