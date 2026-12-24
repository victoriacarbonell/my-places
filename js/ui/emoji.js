/** The emoji picker for types: the full one (search and categories), loaded on first use, or a short grid if it cannot load. */
import { EN, LANG, T } from '../core/i18n.js';
import { firstChar } from '../core/text.js';

const EMOJIS = [
  '📍',
  '⭐',
  '❤️',
  '✨',
  '🛍️',
  '👗',
  '🧥',
  '👟',
  '💍',
  '🕶️',
  '🪴',
  '💐',
  '🍽️',
  '🍕',
  '🍣',
  '🍜',
  '🌮',
  '🍔',
  '🥐',
  '🥗',
  '🍷',
  '🍺',
  '🍸',
  '🍹',
  '☕',
  '🧋',
  '🍦',
  '🍰',
  '🧁',
  '🍫',
  '🧺',
  '🎨',
  '🧶',
  '🏺',
  '📷',
  '🎭',
  '🎬',
  '🎵',
  '🏛️',
  '⛪',
  '🎡',
  '🎢',
  '🌅',
  '📚',
  '🌳',
  '⛰️',
  '🏖️',
  '🏊',
  '🧘',
  '💆',
  '🛏️',
  '🐶',
];
// Full emoji picker (all emojis, Spanish search and categories), loaded on first use.
// The short list above is the fallback when the picker cannot load (e.g. offline).
const EPK = new URL('vendor/emoji-picker/', location.href).href; // copied into the app by scripts/vendor.mjs
const EDATA = EPK + `data/${EN ? 'en' : 'es'}.json`;
let pickerLib = null;
async function newPicker() {
  pickerLib = pickerLib || Promise.all([import(EPK + 'picker.js'), import(EPK + 'i18n/' + LANG + '.js')]);
  const [{ default: Picker }, { default: i18n }] = await pickerLib;
  const p = new Picker({ locale: LANG, dataSource: EDATA, i18n });
  const t = document.documentElement.dataset.theme;
  if (t) p.classList.add(t);
  return p;
}
export const emojiGrid = () =>
  `<div class="egrid" hidden><div class="epk"></div><div class="efb" hidden><div class="eg">${EMOJIS.map((e) => `<button type="button" data-e="${e}" aria-label="${e}">${e}</button>`).join('')}</div><input placeholder="${T('O escribe otro con el teclado de emojis', 'Or type another with the emoji keyboard')}" aria-label="${T('Otro emoji', 'Other emoji')}"></div></div>`;
// Emoji buttons (.ebtn inside an .erow) open the shared grid under their row.
export function wireEmoji(root, onPick) {
  const g = root.querySelector('.egrid');
  let cur = null,
    ready = false;
  const pick = (v) => {
    if (!cur || !v) return;
    cur.textContent = v;
    cur.dataset.v = v;
    g.hidden = true;
    onPick && onPick(cur, v);
  };
  const show = () => requestAnimationFrame(() => g.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  async function mount() {
    if (ready) return;
    ready = true;
    try {
      const p = await newPicker();
      p.addEventListener('emoji-click', (e) => pick(e.detail.unicode));
      g.querySelector('.epk').append(p);
    } catch {
      g.querySelector('.efb').hidden = false;
    } // offline: short list + emoji keyboard
    show();
  }
  root.querySelectorAll('.ebtn').forEach(
    (b) =>
      (b.onclick = () => {
        if (cur === b && !g.hidden) {
          g.hidden = true;
          return;
        }
        cur = b;
        b.closest('.erow').after(g);
        g.hidden = false;
        mount();
        show();
      }),
  );
  g.querySelector('.eg').onclick = (e) => {
    const x = e.target.closest('[data-e]');
    if (x) pick(x.dataset.e);
  };
  const inp = g.querySelector('.efb input');
  inp.onchange = () => {
    pick(firstChar(inp.value));
    inp.value = '';
  };
}
