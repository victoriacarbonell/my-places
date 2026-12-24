/*
 * Where you are. On launch, like a phone app: if the permission is not decided yet, explain why
 * and ask (the button triggers the system prompt). If it is blocked, a web page cannot show that
 * prompt again, so explain how to unblock it. "Ahora no" stops asking for 3 days.
 */
import { $, toast } from '../core/dom.js';
import { T } from '../core/i18n.js';
import { me, setMe } from '../core/position.js';
import { saveUI, U } from '../core/store.js';
import { draft } from './draft.js';
import { drawMe, fitAll, map } from './map.js';
import { closeSheet, openSheet } from './sheet.js';
import { renderList } from './views.js';

const IOS =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const ANDROID = /Android/.test(navigator.userAgent);
// Opened from the share sheet or a shared link: that comes first, so do not ask for location this time.
const INCOMING = /^#[sj]=/.test(location.hash) || /[?&](share_|a=)/.test(location.search);
const ASK_AGAIN_MS = 3 * 864e5;
const PERMISSION_DENIED = 1;

const DENIED = T(
  'La ubicación está bloqueada. En Safari: botón de la izquierda de la barra de direcciones → Ajustes del sitio web → Ubicación → Permitir.',
  'Location is blocked. In Safari: button on the left of the address bar → Website Settings → Location → Allow.',
);

/** Asks the device where it is; on success, it is shown on the map. Rejects with the browser's error. */
function findMe() {
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMe({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        drawMe();
        resolve(me);
      },
      reject,
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    ),
  );
}

// A denied permission is always explained (even on launch); other failures only when asked.
function explainFailure(err, quiet) {
  if (err?.code === PERMISSION_DENIED) {
    if (draft && $('#f')) toast(DENIED, 9000);
    else if (!quiet) openLocSheet(true);
  } else if (!quiet)
    toast(
      T(
        'No he podido obtener tu ubicación. Inténtalo de nuevo.',
        'Could not get your location. Please try again.',
      ),
    );
}

/** Finds where you are, then runs `then`. `quiet`: no messages unless it is blocked; `fail` runs if it fails. */
export function locate(then, quiet, fail) {
  if (!navigator.geolocation) {
    if (!quiet) toast(T('Este navegador no da la ubicación', 'This browser does not share your location'));
    fail?.();
    return;
  }
  if (!quiet) toast(T('Buscando tu ubicación…', 'Finding your location…'));
  findMe().then(
    () => then?.(),
    (err) => {
      explainFailure(err, quiet);
      fail?.();
    },
  );
}

const centreOnMe = () => {
  map.setView([me.lat, me.lng], 14);
  renderList();
};

async function permission() {
  try {
    return await navigator.permissions.query({ name: 'geolocation' });
  } catch {
    return null; // the Permissions API is missing (older Safari): just try
  }
}

/** On launch: centre the map on where you are if allowed, else on your places, and maybe ask. */
export async function bootLocation() {
  if (!navigator.geolocation) return fitAll();
  const perm = await permission();
  // Unblocked from the phone's settings while the app is open: use it straight away.
  if (perm)
    perm.onchange = () => {
      if (perm.state !== 'granted') return;
      locate(() => {
        centreOnMe();
        if ($('#loc-sheet')) closeSheet();
      }, true);
    };
  if (!perm || perm.state === 'granted') return locate(centreOnMe, true, fitAll);
  fitAll();
  if (INCOMING || (U.locAsk && Date.now() - U.locAsk < ASK_AGAIN_MS)) return;
  openLocSheet(perm.state === 'denied');
}

async function askLocation() {
  try {
    await findMe();
    delete U.locAsk;
    saveUI();
    closeSheet();
    centreOnMe();
  } catch (err) {
    if (err?.code === PERMISSION_DENIED) return openLocSheet(true);
    toast(
      T(
        'No encuentro tu ubicación. Revisa que la ubicación del móvil esté activada.',
        'I cannot find your location. Check that location is turned on in your phone.',
      ),
      5000,
    );
  }
}

const IOS_STEPS = T(
  `<li>Abre <b>Ajustes</b> del iPhone → <b>Privacidad y seguridad</b> → <b>Localización</b> y actívala.</li>
    <li>En esa misma pantalla, entra en <b>Sitios web de Safari</b> y elige <b>Mientras se usa la app</b>.</li>
    <li>Si abres la app desde Safari: toca <b>aA</b> en la barra de direcciones → <b>Ajustes del sitio web</b> → <b>Ubicación</b> → <b>Permitir</b>.</li>`,
  `<li>Open the iPhone <b>Settings</b> → <b>Privacy & Security</b> → <b>Location Services</b> and turn it on.</li>
    <li>On that same screen, open <b>Safari Websites</b> and choose <b>While Using the App</b>.</li>
    <li>If you open the app in Safari: tap <b>aA</b> in the address bar → <b>Website Settings</b> → <b>Location</b> → <b>Allow</b>.</li>`,
);
const ANDROID_STEPS = T(
  `<li>Activa la <b>ubicación</b> del móvil (desliza desde arriba y toca Ubicación).</li>
    <li>Si tienes la app instalada: mantén pulsado su icono → <b>Información de la app</b> → <b>Permisos</b> → <b>Ubicación</b> → <b>Permitir</b>.</li>
    <li>Si la abres en Chrome: toca el icono a la izquierda de la dirección → <b>Permisos</b> → <b>Ubicación</b> → <b>Permitir</b>.</li>`,
  `<li>Turn on your phone's <b>location</b> (swipe down and tap Location).</li>
    <li>If the app is installed: press and hold its icon → <b>App info</b> → <b>Permissions</b> → <b>Location</b> → <b>Allow</b>.</li>
    <li>If you open it in Chrome: tap the icon left of the address → <b>Permissions</b> → <b>Location</b> → <b>Allow</b>.</li>`,
);
// How to unblock it, for this device, or for both kinds when it is neither.
function unblockSteps() {
  if (IOS) return `<ol class="steps">${IOS_STEPS}</ol>`;
  if (ANDROID) return `<ol class="steps">${ANDROID_STEPS}</ol>`;
  return `<h3>iPhone</h3><ol class="steps">${IOS_STEPS}</ol><h3>Android</h3><ol class="steps">${ANDROID_STEPS}</ol>`;
}

/** Why the app asks for your location; if `blocked`, also how to unblock it. */
function openLocSheet(blocked) {
  openSheet(`<div id="loc-sheet" class="locsheet"><div class="locic">📍</div>
    <h2>${blocked ? T('La ubicación está bloqueada', 'Location is blocked') : T('¿Activamos tu ubicación?', 'Turn on your location?')}</h2>
    <p class="sub">${T('Sirve para abrir el mapa donde estás, ver a qué distancia tienes cada sitio y encontrar tus pendientes cerca. No se guarda ni se envía a ningún sitio.', 'It is used to open the map where you are, show how far each place is and find places to visit nearby. It is not stored or sent anywhere.')}</p>
    ${blocked ? `<p>${T('El navegador no deja que una web vuelva a pedir el permiso, así que tienes que activarlo tú:', 'The browser does not let a web page ask again, so you need to turn it on yourself:')}</p>${unblockSteps()}` : ''}
    <div class="row" style="margin-top:16px"><button class="btn" id="loc-no">${T('Ahora no', 'Not now')}</button><button class="btn main" id="loc-yes">${blocked ? T('Ya lo he activado', 'I have turned it on') : T('Activar ubicación', 'Turn on location')}</button></div></div>`);
  $('#loc-no').onclick = () => {
    U.locAsk = Date.now();
    saveUI();
    closeSheet();
  };
  $('#loc-yes').onclick = askLocation;
}
