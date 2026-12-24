/*
 * Links opened from outside: "#s=…" (shared places), "#j=…" (an invite to a shared list),
 * "?share_text=…" (the Android share sheet) and "?a=…" (the home-screen icon's shortcuts, see
 * manifest.webmanifest).
 */
import { toast } from '../core/dom.js';
import { T } from '../core/i18n.js';
import { saveUI, U } from '../core/store.js';
import { readShare, unpackShare } from '../io/share-code.js';
import { openNewPlace } from './form.js';
import { openJoin } from './join.js';
import { openNear } from './nearby.js';
import { takeText } from './paste.js';
import { openPick } from './pick.js';
import { openShareIn } from './share-in.js';

const SHORTCUTS = { pick: openPick, near: openNear };

function join(code) {
  if (/^[a-f0-9]{16,64}$/i.test(code)) {
    U.joinCode = code;
    saveUI();
  } else toast(T('Ese enlace de invitación no es válido', 'That invite link is not valid'));
  openJoin();
}

async function openShared(code) {
  try {
    openShareIn(readShare(await unpackShare(code)));
  } catch {
    toast(
      T('Ese enlace de sitios no es válido o está incompleto', 'That link is not valid or is incomplete'),
      4000,
    );
  }
}

/** What the page was opened with, if anything. */
function incoming() {
  const q = new URLSearchParams(location.search);
  const text = ['share_title', 'share_text', 'share_url']
    .map((k) => q.get(k) || '')
    .filter(Boolean)
    .join('\n');
  return { hash: location.hash, text, action: q.get('a') };
}

export async function handleIncoming() {
  const { hash, text, action } = incoming();
  // Taken out of the address, so reloading does not open it again.
  if (/^#[sj]=/.test(hash) || text || action) history.replaceState(null, '', location.pathname);
  if (action === 'add' && !text) return openNewPlace();
  if (SHORTCUTS[action]) return SHORTCUTS[action]();
  if (hash.startsWith('#j=')) return join(hash.slice(3));
  if (U.joinCode) return openJoin(); // an invite still waiting (e.g. after signing in)
  if (hash.startsWith('#s=')) return openShared(hash.slice(3));
  if (text) {
    openNewPlace();
    takeText(text);
  }
}

export function wireIncoming() {
  addEventListener('hashchange', () => {
    if (/^#[sj]=/.test(location.hash)) handleIncoming();
  });
}
