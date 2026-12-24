/** Small helpers for the page: finding elements, escaping text for HTML, dates and the toast. */
export const $ = (selector) => document.querySelector(selector);

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Text made safe to put inside HTML, attributes included. */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c]);

/** A short id that is unique enough for one person's places. */
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// A colour goes into a style attribute, so only a hex colour is let through: anything else in
// data from outside (an imported copy, a shared link or list) could load things from other servers.
export const col = (c) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#94a3b8');

/** A web address with its scheme ("instagram.com/x" → "https://instagram.com/x"), or ''. */
export function okUrl(u) {
  if (!u) return '';
  return /^https?:\/\//i.test(u) ? u : 'https://' + u;
}

const pad = (n) => String(n).padStart(2, '0');
/** Today's date on this device, as 'YYYY-MM-DD'. */
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let toastTimer;
/** Shows a short message at the bottom of the screen for `ms` milliseconds. */
export function toast(message, ms = 2600) {
  const t = $('#toast');
  t.textContent = message;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}

/** Downloads `text` as a file called `name`. */
export function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
