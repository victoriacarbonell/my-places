/** The tags in the form: yours, new ones typed, and suggestions. */
import { $, esc, toast } from '../core/dom.js';
import { T } from '../core/i18n.js';
import { allTags, DEF_TAGS, hasTag, sameTag, tagsOf } from '../core/places.js';
import { draft } from './draft.js';
import { openForm } from './form.js';

const MAX_TAGS = 15;

/** Adds a tag to a place unless it already has it (in any capitals). Returns whether it was added. */
export function takeTag(p, text) {
  const tag = (text || '').replace(/^#/, '').replace(/\s+/g, ' ').trim().slice(0, 30);
  const tags = tagsOf(p);
  if (!tag || tags.some((x) => sameTag(x, tag))) return false;
  if (tags.length >= MAX_TAGS) {
    toast(T('Máximo 15 etiquetas por sitio', 'At most 15 tags per place'));
    return false;
  }
  p.tags = [...tags, tag];
  return true;
}

// Your tags and the default ones that the place does not have yet, each once.
function suggestions(p) {
  const all = [...allTags(), ...DEF_TAGS];
  return all.filter((t, i) => !hasTag(p, t) && all.findIndex((x) => sameTag(x, t)) === i).slice(0, 10);
}

export function tagsHTML(p) {
  const tags = tagsOf(p);
  const chips = tags.map(
    (t, i) =>
      `<span class="chip on">${esc(t)}<button type="button" data-rt="${i}" aria-label="${T('Quitar', 'Remove')} ${esc(t)}">×</button></span>`,
  );
  const sugg = suggestions(p).map(
    (t) => `<button type="button" class="chip" data-at="${esc(t)}">＋ ${esc(t)}</button>`,
  );
  return `<label for="f-tag">${T('Etiquetas', 'Tags')}</label>
    <div class="tagbox">${chips.join('')}<input id="f-tag" list="f-taglist" placeholder="${tags.length ? T('Otra nueva…', 'Another new one…') : T('Escribe una nueva…', 'Type a new one…')}" autocomplete="off" enterkeyhint="done" maxlength="30"><button type="button" class="btn sm" id="f-tagadd">${T('＋ Añadir', '＋ Add')}</button></div>
    <p class="hint" style="margin:4px 0 0">${T('Crea las que quieras: escríbela y pulsa «Añadir» o Intro. También puedes tocar una de abajo.', 'Make any you like: type it and tap “Add” or Enter. You can also tap one below.')}</p>
    <datalist id="f-taglist">${allTags()
      .map((t) => `<option value="${esc(t)}">`)
      .join('')}</datalist>
    ${sugg.length ? `<div class="chips sugg">${sugg.join('')}</div>` : ''}`;
}

// Draws the form again, with the cursor back in the tag box.
function addTag(text) {
  takeTag(draft, text);
  openForm(true);
  requestAnimationFrame(() => $('#f-tag')?.focus());
}

function wireInput(input) {
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addTag(input.value);
    } else if (e.key === 'Backspace' && !input.value && tagsOf(draft).length) {
      draft.tags = tagsOf(draft).slice(0, -1);
      addTag('');
    }
  });
  // A comma ends a tag (phone keyboards do not always report it as a key), and so does picking a suggestion.
  input.addEventListener('input', (e) => {
    const picked =
      e.inputType === 'insertReplacementText' ||
      (e.inputType === undefined && allTags().includes(input.value));
    if (input.value.includes(',')) addTag(input.value.replace(/,/g, ''));
    else if (picked) addTag(input.value);
  });
}

export function wireTags(s) {
  const input = $('#f-tag');
  wireInput(input);
  $('#f-tagadd').onclick = () => {
    if (input.value.trim()) return addTag(input.value);
    input.focus();
    toast(T('Escribe primero el nombre de la etiqueta', 'Type the name of the tag first'));
  };
  for (const b of s.querySelectorAll('[data-rt]'))
    b.onclick = () => {
      draft.tags = tagsOf(draft).filter((_, i) => i !== +b.dataset.rt);
      openForm(true);
    };
  for (const b of s.querySelectorAll('[data-at]'))
    b.onclick = () => {
      takeTag(draft, b.dataset.at);
      openForm(true);
    };
}
