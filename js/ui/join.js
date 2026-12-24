/** Invite links to a shared list (#j=<code>). The code is kept until the person signs in and joins, or says no. */
import { $, toast } from '../core/dom.js';
import { T } from '../core/i18n.js';
import { saveUI, U } from '../core/store.js';
import { openSList } from './shared-list.js';
import { closeSheet, onSheet, openSheet } from './sheet.js';
import { sb, session } from '../cloud/client.js';
import { openLogin } from '../cloud/login.js';
import { myName, refreshShared } from '../cloud/shared.js';

let joining = false;

const forgetInvite = () => {
  delete U.joinCode;
  saveUI();
};

const joinHTML =
  () => `<div id="jn-sheet" class="locsheet"><div class="locic">👯</div><h2>${T('Te han invitado a una lista compartida', 'You have been invited to a shared list')}</h2>
    <p class="sub">${session ? T('Al unirte verás sus sitios y podrás añadir los tuyos. Los demás verán tu nombre.', 'When you join you will see its places and can add yours. The others will see your name.') : T('Inicia sesión para unirte. Tus sitios personales siguen siendo solo tuyos.', 'Sign in to join. Your own places stay yours only.')}</p>
    <div class="row" style="margin-top:16px"><button class="btn" id="jn-no">${T('Ahora no', 'Not now')}</button><button class="btn main" id="jn-yes">${session ? T('Unirme', 'Join') : T('Iniciar sesión', 'Sign in')}</button></div></div>`;

async function join(code) {
  joining = true;
  $('#jn-yes').disabled = true;
  try {
    const { data, error } = await sb.rpc('join_shared_list', { p_code: code, p_name: myName() });
    if (error) throw error;
    forgetInvite();
    await refreshShared();
    openSList(data);
    toast(T('Ya estás en la lista', 'You are in the list'));
  } catch {
    forgetInvite();
    closeSheet();
    toast(
      T(
        'Ese enlace de invitación no funciona: puede que lo hayan cambiado. Pide uno nuevo.',
        'That invite link does not work: it may have been changed. Ask for a new one.',
      ),
      6000,
    );
  } finally {
    joining = false;
  }
}

// Still restoring the session saved on the device: it will call openJoin itself (see onSession).
async function restoring() {
  if (session) return false;
  const { data } = await sb.auth.getSession().catch(() => ({ data: {} }));
  return !!data.session;
}

export async function openJoin() {
  const code = U.joinCode;
  if (!code || joining) return;
  if (!sb) {
    forgetInvite();
    return toast(
      T(
        'Esta copia de la app no tiene la nube configurada, así que no puede abrir listas compartidas.',
        'This copy of the app has no cloud set up, so it cannot open shared lists.',
      ),
      5000,
    );
  }
  if ((await restoring()) || onSheet('jn-sheet')) return;
  openSheet(joinHTML());
  $('#jn-no').onclick = () => {
    forgetInvite();
    closeSheet();
  };
  $('#jn-yes').onclick = () => (session ? join(code) : openLogin(openJoin));
}
