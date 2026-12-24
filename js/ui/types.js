/** Editing the place types in Settings: name, emoji and colour, deleting and adding. */
import { $, col, esc, toast } from '../core/dom.js';
import { T } from '../core/i18n.js';
import { D, emo, save, U } from '../core/store.js';
import { addCat } from './categories.js';
import { wireEmoji } from './emoji.js';
import { confirmTap } from './sheet.js';
import { renderAll } from './views.js';

const typeRow = (c, i) => `<div class="mng erow">
  <button class="ebtn" data-ci="${i}" data-v="${esc(emo(c))}" aria-label="${T('Cambiar emoji', 'Change emoji')}">${esc(emo(c))}</button>
  <input type="color" data-cc="${i}" value="${col(c.color)}" aria-label="Color">
  <input data-cn="${i}" value="${esc(c.name)}" aria-label="${T('Nombre del tipo', 'Type name')}">
  <button class="x" data-dc="${i}" aria-label="${T('Borrar tipo', 'Delete type')}">×</button>
</div>`;

export const typesHTML = () => `<div>${D.cats.map(typeRow).join('')}</div>
  <div class="row erow">
    <button class="ebtn" id="s-newe" data-v="📍" aria-label="${T('Elegir emoji', 'Choose emoji')}">📍</button>
    <input id="s-newc" placeholder="${T('Nuevo tipo (ej. Floristerías)', 'New type (e.g. Florists)')}">
    <button class="btn" id="s-addc" style="flex:none">${T('Añadir', 'Add')}</button>
  </div>`;

const changed = () => {
  save();
  renderAll();
};

/** Deletes a type on the second tap; its places move to "Otros" (or the first type). */
function deleteType(button, reopen) {
  if (D.cats.length < 2) return toast(T('Necesitas al menos un tipo', 'You need at least one type'));
  const c = D.cats[+button.dataset.dc];
  if (!confirmTap('c' + c.id)) {
    button.textContent = '?';
    return toast(
      T('Toca otra vez: sus sitios pasarán a otro tipo', 'Tap again: its places will move to another type'),
    );
  }
  D.cats = D.cats.filter((x) => x.id !== c.id);
  const to = (D.cats.find((x) => x.id === 'otro') || D.cats[0]).id;
  for (const p of D.places) if (p.cat === c.id) p.cat = to;
  U.cats = U.cats.filter((x) => x !== c.id);
  changed();
  reopen();
}

/** Wires the rows made by typesHTML(); `reopen` draws the sheet again after a type is added or deleted. */
export function wireTypes(s, reopen) {
  for (const input of s.querySelectorAll('[data-cn]'))
    input.onchange = () => {
      const name = input.value.trim();
      if (!name) return;
      D.cats[+input.dataset.cn].name = name;
      changed();
    };
  for (const input of s.querySelectorAll('[data-cc]'))
    input.oninput = () => {
      D.cats[+input.dataset.cc].color = input.value;
      changed();
    };
  wireEmoji(s, (b, emoji) => {
    if (b.dataset.ci == null) return; // the new type's emoji, read when it is added
    D.cats[+b.dataset.ci].emoji = emoji;
    changed();
  });
  for (const b of s.querySelectorAll('[data-dc]')) b.onclick = () => deleteType(b, reopen);
  $('#s-addc').onclick = () => {
    const name = $('#s-newc').value.trim();
    if (!name) return;
    addCat(name, $('#s-newe').dataset.v);
    reopen();
  };
}
