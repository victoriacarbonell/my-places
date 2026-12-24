/** The account part of the settings, signing out, and following the session. */
// Everything of the account leaves this device; it stays in the cloud.
import { esc, toast } from '../core/dom.js';
import { T } from '../core/i18n.js';
import { clearPhotos } from '../core/photos.js';
import { forget, KEY, persist, SKEY } from '../core/storage.js';
import { D, resetData, U } from '../core/store.js';
import { openSettings } from '../ui/settings.js';
import { closeSheet, confirmTap } from '../ui/sheet.js';
import { renderAll } from '../ui/views.js';
import { userOf } from './accounts.js';
import { sb, session, setSession } from './client.js';
import { loginHTML, wireLogin } from './login.js';
import { refreshShared, setShared } from './shared.js';
import { onSession, scheduleSync, sync } from './sync.js';

async function signOut() {
  await sb.auth.signOut().catch(() => null); // offline: the session is forgotten here anyway
  setSession(null);
  resetData();
  await clearPhotos();
  setShared(null);
  forget(SKEY);
  delete U.slist;
  persist(KEY, D);
  U.cats = [];
  U.zone = 'all';
  renderAll();
  closeSheet();
  toast(T('Sesión cerrada', 'Signed out'));
}
function ago(t) {
  if (!t) return T('todavía no', 'not yet');
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return T('ahora mismo', 'just now');
  if (m < 60) return T(`hace ${m} min`, `${m} min ago`);
  return T(`hace ${Math.round(m / 60)} h`, `${Math.round(m / 60)} h ago`);
}
export function accountHTML() {
  if (!sb)
    return `<p class="hint" style="margin:0">${T('La sincronización en la nube no está configurada en esta copia de la app.', 'Cloud sync is not set up in this copy of the app.')}</p>`;
  if (!session)
    return `<p class="hint" style="margin:0 0 8px">${T('Inicia sesión para guardar tus sitios en la nube: no se pierden si borras el navegador y los tienes en todos tus dispositivos.', 'Sign in to keep your places in the cloud: they are not lost if you clear the browser, and you have them on all your devices.')}</p>
    ${loginHTML()}`;
  const u = session.user,
    un = userOf(u),
    name = u.user_metadata?.full_name || un || u.email;
  return `<div class="acct"><b>${esc(name)}</b><small>${un ? esc(T('Usuario: ', 'Username: ') + un) : esc(u.email || '')}</small><small>${T('Sincronizado', 'Synced')} ${esc(ago(D.sync.last))}</small></div>
    <div class="row"><button class="btn" id="s-sync">${T('Sincronizar ahora', 'Sync now')}</button><button class="btn danger" id="s-logout">${T('Cerrar sesión', 'Sign out')}</button></div>`;
}
export function wireAccount(s) {
  if (s.querySelector('#lg-box')) wireLogin(s, () => openSettings());
  const sy = s.querySelector('#s-sync');
  if (sy)
    sy.onclick = async () => {
      sy.textContent = T('Sincronizando…', 'Syncing…');
      await sync();
      openSettings();
    };
  const lo = s.querySelector('#s-logout');
  if (lo)
    lo.onclick = () => {
      if (!confirmTap('out')) {
        lo.textContent = T('¿Seguro? Toca otra vez', 'Sure? Tap again');
        toast(
          T(
            'Se borrarán los datos de este dispositivo; siguen en tu cuenta',
            'The data on this device will be removed; it stays in your account',
          ),
          4000,
        );
        return;
      }
      signOut();
    };
}
/** Follows the session: signing in or out, here or in another tab, and coming back to the app. */
export function watchSession() {
  if (!sb) return;
  sb.auth.onAuthStateChange((event, s) => {
    onSession(s);
    // Back from Google: the one-time code is no longer needed in the address.
    if (s && /[?&]code=/.test(location.search))
      history.replaceState(null, '', location.pathname + location.hash);
  });
  sb.auth
    .getSession()
    .then(({ data }) => onSession(data.session))
    .catch(() => null); // offline: onAuthStateChange reports it later
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    scheduleSync();
    if (U.slist) refreshShared().catch(() => null);
  });
  addEventListener('online', scheduleSync);
}
