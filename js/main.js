/*!
 * Mis sitios — personal map of recommended places
 * Copyright (c) 2026 Victoria Carbonell Sánchez.
 * Licensed under the PolyForm Strict License 1.0.0. See LICENSE.
 */
/*
 * Entry point: wires the page and starts the app. The modules, by layer:
 *   core/   the data and its rules, with no screens: state, saving, filters, hours, photos…
 *   io/     talking to the outside world: OpenStreetMap, shared links, Google Takeout
 *   ui/     the screens: map, list, album and the bottom sheet with its forms
 *   cloud/  Supabase: sign-in, sync and shared lists
 */
import { $, toast, today } from './core/dom.js';
import { LANG, T } from './core/i18n.js';
import { adoptOldPhotos, loadPhotos } from './core/photos.js';
import { me } from './core/position.js';
import { onSave, save, saveUI, U } from './core/store.js';
import { openSoon, renderSoon } from './ui/calendar.js';
import { wireSidebar } from './ui/categories.js';
import { translateStatic } from './ui/english.js';
import { openForm, openNewPlace } from './ui/form.js';
import { wireTakeoutFile } from './ui/google-import.js';
import { watchPaint } from './ui/html.js';
import { handleIncoming, wireIncoming } from './ui/incoming.js';
import { bootLocation, locate } from './ui/location.js';
import { endPick, fitAll, map } from './ui/map.js';
import { openNear } from './ui/nearby.js';
import { openPick } from './ui/pick.js';
import { openPlans } from './ui/plans.js';
import { applyTheme, openSettings, wireImportFile } from './ui/settings.js';
import { openShareOut } from './ui/share-out.js';
import { openShared } from './ui/shared-home.js';
import { closeSheet } from './ui/sheet.js';
import { openStats } from './ui/stats.js';
import { applySide, fillAreas, renderAll, renderList, setView, wireToolbar } from './ui/views.js';
import { watchSession } from './cloud/auth.js';
import { scheduleSync } from './cloud/sync.js';

const leavePlan = () => {
  delete U.plan;
  delete U.slist;
  renderAll();
  fitAll();
};
const soonChip = (e) => {
  if (!e.target.closest('[data-x]')) return openSoon();
  U.soonOff = today(); // "×": hidden until tomorrow
  saveUI();
  renderSoon();
};
const centreOnMe = () =>
  locate(() => {
    map.setView([me.lat, me.lng], 15);
    U.sort = 'near';
    renderAll();
  });
const cancelPick = () => {
  endPick();
  openForm(true);
};
const BUTTONS = {
  '#back': closeSheet,
  '#addBtn': () => openNewPlace(),
  '#setBtn': () => openSettings(),
  '#statsBtn': () => openStats(),
  '#nearBtn': () => openNear(),
  '#pickBtn': () => openPick(),
  '#shareBtn': () => openShareOut(),
  '#plansBtn': () => (U.ptab === 'shared' ? openShared() : openPlans()),
  '#planChip': leavePlan,
  '#soonChip': soonChip,
  '#locBtn': centreOnMe,
  '#pickCancel': cancelPick,
};

function wire() {
  for (const [q, handler] of Object.entries(BUTTONS)) $(q).onclick = handler;
  wireSidebar();
  wireToolbar();
  wireImportFile();
  wireTakeoutFile();
  wireIncoming();
  addEventListener('keydown', (e) => e.key === 'Escape' && closeSheet());
  const offline = T(
    'Sin conexión: puedes ver y editar tus sitios. Buscar sitios necesita internet.',
    'Offline: you can view and edit your places. Searching needs a connection.',
  );
  addEventListener('offline', () => toast(offline, 5000));
}

document.documentElement.lang = LANG;
watchPaint();
applyTheme();
translateStatic();
wire();
watchSession();
onSave(scheduleSync);

// Show the saved places, then centre the map on where you are (falls back to your places).
applySide();
renderAll();
setView(U.view);
loadPhotos().then((any) => {
  if (adoptOldPhotos()) save();
  if (any) renderList();
});
bootLocation();
fillAreas();
handleIncoming();

// Works offline once loaded (see sw.js). Searches and new map areas need a connection.
if ('serviceWorker' in navigator)
  addEventListener('load', () =>
    navigator.serviceWorker.register('sw.js').catch(() => {
      // Not available (e.g. a private window): the app still works, only not offline.
    }),
  );
