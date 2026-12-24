/** The photos in the form. draft._ph is the working list of keys; draft._new, the photos added in this form. */
import { esc, toast, uid } from '../core/dom.js';
import { T } from '../core/i18n.js';
import { MAX_PICS, PH, shrink } from '../core/photos.js';
import { cat } from '../core/store.js';
import { draft } from './draft.js';
import { openForm } from './form.js';
import { hero } from './html.js';

const photoHTML = (p, k, i) => {
  const cover = i
    ? `<button type="button" class="cv" data-cv="${i}" aria-label="${T('Poner de portada', 'Make it the cover')}">☆</button>`
    : `<span class="cv on">★ ${T('Portada', 'Cover')}</span>`;
  return `<div class="phi"><img src="${esc(p._new[k] || PH.get(k) || '')}" alt=""><button type="button" class="rm" data-rm="${i}" aria-label="${T('Quitar foto', 'Remove photo')}">×</button>${cover}</div>`;
};

export function photosHTML(p) {
  const n = p._ph.length;
  const add =
    n < MAX_PICS
      ? `<label class="phadd" for="f-photo">＋<span>${n ? T('Añadir', 'Add') : T('Añadir fotos', 'Add photos')}</span></label>`
      : '';
  return `<label>${T('Fotos', 'Photos')}</label>
    ${n ? '' : hero(cat(p.cat), null, 'small')}
    <div class="phs">${p._ph.map((k, i) => photoHTML(p, k, i)).join('')}${add}</div>
    <input type="file" id="f-photo" accept="image/*" multiple hidden>
    <p class="hint">${T('La primera es la portada. Si no pones fotos, se muestra el dibujo de su tipo.', "The first one is the cover. Without photos, its type's illustration is shown.")}</p>`;
}

async function addPhotos(files) {
  const d = draft;
  let unreadable = 0;
  for (const f of files) {
    if (d._ph.length >= MAX_PICS) {
      toast(T('Máximo ' + MAX_PICS + ' fotos por sitio', 'At most ' + MAX_PICS + ' photos per place'));
      break;
    }
    try {
      const k = 'ph' + uid();
      d._new[k] = await shrink(f);
      d._ph.push(k);
    } catch {
      unreadable++;
    }
  }
  if (unreadable) toast(T('No he podido leer alguna imagen', 'Could not read some images'));
  if (draft === d) openForm(true);
}

export function wirePhotos(s) {
  s.querySelector('#f-photo').onchange = (e) => {
    const files = [...e.target.files];
    e.target.value = ''; // so choosing the same file again works
    addPhotos(files);
  };
  for (const b of s.querySelectorAll('[data-rm]'))
    b.onclick = () => {
      const [k] = draft._ph.splice(+b.dataset.rm, 1);
      delete draft._new[k];
      openForm(true);
    };
  for (const b of s.querySelectorAll('[data-cv]'))
    b.onclick = () => {
      draft._ph.unshift(...draft._ph.splice(+b.dataset.cv, 1));
      openForm(true);
    };
}
