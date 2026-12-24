/** Sharing a selection of places, or a plan, by link. */
import { $, esc, toast } from '../core/dom.js';
import { filtered } from '../core/filters.js';
import { EN, nPlaces, T } from '../core/i18n.js';
import { saveUI, U } from '../core/store.js';
import { MAX_SHARE, packShare, shareData } from '../io/share-code.js';
import { openSheet } from './sheet.js';

function whatEN(n) {
  if (n > MAX_SHARE) return `the first ${MAX_SHARE} of the ${n} places`;
  return n === 1 ? 'the place' : `the ${n} places`;
}
function whatES(n) {
  if (n > MAX_SHARE) return `los ${MAX_SHARE} primeros de los ${n}`;
  return n === 1 ? 'el sitio' : `los ${n} sitios`;
}

function introText(n, planName) {
  if (planName)
    return T(
      `Vas a compartir «${esc(planName)}» con sus ${n} sitios, en orden. Quien abra el enlace podrá añadirlo a su app.`,
      `You are about to share “${esc(planName)}” with its ${n} places, in order. Whoever opens the link can add it to their app.`,
    );
  return EN
    ? `You are about to share ${whatEN(n)} you see now in the list, with your filters. Whoever opens the link can see them and add them to their app.`
    : `Vas a compartir ${whatES(n)} que ves ahora en la lista, con tus filtros. Quien abra el enlace podrá verlos y añadirlos a su app.`;
}

const shareHTML = (
  n,
  planName,
) => `<h2>${planName ? T('Compartir plan', 'Share plan') : T('Compartir sitios', 'Share places')}</h2>
    <p class="sub">${introText(n, planName)}</p>
    <label for="sh-name">${T('Tu nombre', 'Your name')}</label>
    <input id="sh-name" value="${esc(U.myName || '')}" placeholder="${T('Para que sepan quién se los recomienda', 'So they know who is recommending them')}" autocomplete="name">
    <div class="checks" style="margin-top:12px"><label><input type="checkbox" id="sh-notes"> ${T('Incluir mis notas y qué pedir', 'Include my notes and what to order')}</label><label><input type="checkbox" id="sh-rate"> ${T('Incluir mis estrellas', 'Include my stars')}</label></div>
    <p class="hint">${T('No se comparten tus fotos, ni quién te los recomendó, ni nada de tu cuenta.', 'Your photos, who recommended them to you and your account are not shared.')}</p>
    <div class="row" style="margin-top:16px"><button class="btn main" id="sh-go">${T('Compartir enlace', 'Share link')}</button></div>`;

// The title of the share (and of the message, in apps that use it).
function shareTitle(by, planName, n) {
  if (planName)
    return (
      (by ? by + T(' te comparte el plan «', ' shares the plan “') : T('Plan «', 'Plan “')) +
      planName +
      T('»', '”')
    );
  return (by ? by + T(' te recomienda ', ' recommends ') : T('Te recomiendo ', 'I recommend ')) + nPlaces(n);
}

/**
 * Shares the link with the phone's share sheet if there is one; else, or if it fails, copies it
 * and says `copied`.
 */
export async function sendLink(
  title,
  url,
  copied = T(
    'Enlace copiado. Pégalo en WhatsApp o donde quieras',
    'Link copied. Paste it in WhatsApp or wherever you like',
  ),
) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text: title, url });
      return;
    } catch (e) {
      if (e?.name === 'AbortError') return; // the person closed the share sheet
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast(copied, 4000);
  } catch {
    toast(T('No se ha podido copiar el enlace', 'Could not copy the link'));
  }
}

async function share(places, planName) {
  const by = $('#sh-name').value.trim().slice(0, 60);
  U.myName = by;
  saveUI();
  const list = places.slice(0, MAX_SHARE);
  const data = shareData(list, by, planName, { notes: $('#sh-notes').checked, rate: $('#sh-rate').checked });
  let url;
  try {
    url = location.origin + location.pathname + '#s=' + (await packShare(data));
  } catch {
    toast(T('No se ha podido crear el enlace', 'Could not create the link'));
    return;
  }
  await sendLink(shareTitle(by, planName, list.length), url);
}

/** Shares `only` (a plan's places, with its name), or else the places the list shows now. */
export function openShareOut(only, planName) {
  const places = only || filtered();
  if (!places.length)
    return toast(
      T('No hay sitios que compartir con estos filtros', 'There are no places to share with these filters'),
    );
  openSheet(shareHTML(places.length, planName));
  $('#sh-go').onclick = () => share(places, planName);
}
