/** Settings: account, place types, imports, language, appearance, map style and backups. */

/** Appearance: 'auto' follows the device; 'light' and 'dark' are forced with data-theme on <html>. */
import { $, toast } from '../core/dom.js';
import { nPlaces, T } from '../core/i18n.js';
import { clearPhotos } from '../core/photos.js';
import { D, save, saveUI, U } from '../core/store.js';
import { downloadBackup, importBackup } from '../io/backup.js';
import { emojiGrid } from './emoji.js';
import { fitAll, MAP_STYLES, setMapStyle } from './map.js';
import { closeSheet, confirmTap, openSheet } from './sheet.js';
import { openStats } from './stats.js';
import { typesHTML, wireTypes } from './types.js';
import { fillAreas, renderAll } from './views.js';
import { openWorld } from './world.js';
import { accountHTML, wireAccount } from '../cloud/auth.js';
import { session } from '../cloud/client.js';

export function applyTheme() {
  const theme = U.theme;
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
}

/** Buttons to choose one of `options` ([value, label]); the current one is marked. */
const choiceHTML = (id, options, current) =>
  `<div class="tog" id="${id}">${options
    .map(([v, label]) => `<button data-v="${v}" class="${current === v ? 'on' : ''}">${label}</button>`)
    .join('')}</div>`;

const LANGUAGES = [
  ['auto', T('Automático', 'Automatic')],
  ['es', 'Español'],
  ['en', 'English'],
];
const THEMES = [
  ['auto', T('Automático', 'Automatic')],
  ['light', T('Claro', 'Light')],
  ['dark', T('Oscuro', 'Dark')],
];

const importsHTML =
  () => `<h3>${T('Importar tus listas de Google Maps', 'Import your Google Maps lists')}</h3>
  <p class="hint" style="margin:0 0 8px">${T('En <b>takeout.google.com</b> marca solo <b>Guardado</b>, descarga el .zip y elígelo aquí (también valen los .csv o .json de dentro).', 'On <b>takeout.google.com</b> select only <b>Saved</b>, download the .zip and choose it here (the .csv or .json files inside also work).')}</p>
  <button class="btn" id="s-gm" style="width:100%">${T('Elegir archivo de Google Takeout', 'Choose a Google Takeout file')}</button>
  <h3>${T('Guardar desde Instagram, TikTok o Google Maps', 'Save from Instagram, TikTok or Google Maps')}</h3>
  <p class="hint" style="margin:0">${T('En Android, con la app instalada en la pantalla de inicio, toca <b>Compartir</b> en el reel o en el sitio y elige <b>Mis sitios</b>.<br>En iPhone: toca <b>Compartir → Copiar enlace</b>, abre la app, toca <b>+</b> y luego <b>📋 Pegar</b>.', 'On Android, with the app installed on your home screen, tap <b>Share</b> on the reel or the place and choose <b>Mis sitios</b>.<br>On iPhone: tap <b>Share → Copy link</b>, open the app, tap <b>+</b> and then <b>📋 Paste</b>.')}</p>`;

const choicesHTML = () => `<h3>${T('Idioma', 'Language')}</h3>
  ${choiceHTML('s-lang', LANGUAGES, U.lang || 'auto')}
  <h3>${T('Apariencia', 'Appearance')}</h3>
  ${choiceHTML('s-theme', THEMES, U.theme)}
  <h3>${T('Estilo del mapa', 'Map style')}</h3>
  ${choiceHTML(
    's-style',
    Object.entries(MAP_STYLES).map(([k, [label]]) => [k, label]),
    U.mapStyle,
  )}`;

const backupHTML = () => `<h3>${T('Copia de seguridad', 'Backup')}</h3>
  <p class="hint" style="margin:0 0 8px">${session ? T('Tus sitios ya se guardan en la nube. Esta copia es un extra.', 'Your places are already saved in the cloud. This copy is an extra.') : T('Sin cuenta, tus sitios solo viven en este navegador. Descarga una copia de vez en cuando.', 'Without an account, your places only live in this browser. Download a copy now and then.')}</p>
  <div class="row"><button class="btn main" id="s-exp">${T('Descargar copia', 'Download copy')}</button><button class="btn" id="s-imp">${T('Importar copia', 'Import copy')}</button></div>
  <div class="row"><button class="btn" id="s-copy">${T('Copiar como texto', 'Copy as text')}</button><button class="btn danger" id="s-wipe">${T('Borrar todos los sitios', 'Delete all places')}</button></div>`;

const settingsHTML = () => `<h2>${T('Ajustes', 'Settings')}</h2>
  <div class="row" style="margin:6px 0 4px"><button class="btn" id="s-stats">📊 ${T('Estadísticas', 'Stats')}</button><button class="btn" id="s-world">🗺️ ${T('Mapa recorrido', 'Travel map')}</button></div>
  <p class="sub">${nPlaces(D.places.length)} ${T(D.places.length === 1 ? 'guardado' : 'guardados', 'saved')}.</p>
  <h3>${T('Cuenta', 'Account')}</h3>
  ${accountHTML()}
  <h3>${T('Tipos de sitio (tus listas)', 'Place types (your lists)')}</h3>
  ${typesHTML()}
  ${emojiGrid()}
  ${importsHTML()}
  ${choicesHTML()}
  ${backupHTML()}`;

/** Calls `choose(value)` when a button of the choice `id` is pressed, and marks it. */
function onChoice(s, id, choose) {
  const buttons = s.querySelectorAll(`#${id} button`);
  for (const b of buttons)
    b.onclick = () => {
      choose(b.dataset.v);
      buttons.forEach((x) => x.classList.toggle('on', x === b));
    };
}

function wireChoices(s) {
  onChoice(s, 's-lang', (lang) => {
    if (lang === 'auto') delete U.lang;
    else U.lang = lang;
    saveUI();
    location.reload(); // every text is written as the page is drawn
  });
  onChoice(s, 's-theme', (theme) => {
    U.theme = theme;
    saveUI();
    applyTheme();
  });
  onChoice(s, 's-style', setMapStyle);
}

async function copyAsText() {
  try {
    await navigator.clipboard.writeText(JSON.stringify(D));
    toast(T('Copiado. Pégalo en una nota para guardarlo', 'Copied. Paste it into a note to keep it'));
  } catch {
    toast(T('No se ha podido copiar', 'Could not copy'));
  }
}

function wipe(button) {
  if (!confirmTap('wipe')) {
    button.textContent = T('¿Seguro? Toca otra vez', 'Sure? Tap again');
    return;
  }
  D.places = [];
  save();
  clearPhotos();
  U.cats = [];
  U.zone = 'all';
  renderAll();
  closeSheet();
  toast(T('Sitios borrados', 'Places deleted'));
}

function wireButtons() {
  $('#s-stats').onclick = openStats;
  $('#s-world').onclick = openWorld;
  $('#s-gm').onclick = () => $('#gmFile').click();
  $('#s-exp').onclick = downloadBackup;
  $('#s-imp').onclick = () => $('#impFile').click();
  $('#s-copy').onclick = copyAsText;
  $('#s-wipe').onclick = (e) => wipe(e.currentTarget);
}

export function openSettings() {
  openSheet(settingsHTML());
  const s = $('#sheet');
  wireAccount(s);
  wireTypes(s, openSettings);
  wireChoices(s);
  wireButtons();
}

/** The hidden file input that "Importar copia" opens. */
export function wireImportFile() {
  $('#impFile').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // so choosing the same file again works
    if (!file) return;
    try {
      const n = await importBackup(await file.text());
      save();
      renderAll();
      fitAll();
      closeSheet();
      toast(T('Importados ', 'Imported ') + nPlaces(n));
      fillAreas();
    } catch {
      toast(T('Ese archivo no es una copia válida', 'That file is not a valid backup'));
    }
  };
}
