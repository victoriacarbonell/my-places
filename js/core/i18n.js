/**
 * Language: the saved choice ('es' or 'en', in the UI state) or the device's. Every visible text is
 * written in both languages where it is used, with T(spanish, english), so none can go missing.
 */
import { load, UIKEY } from './storage.js';

export const LANG = ((l) =>
  l === 'es' || l === 'en' ? l : (navigator.language || 'es').toLowerCase().startsWith('es') ? 'es' : 'en')(
  (load(UIKEY) || {}).lang,
);
export const EN = LANG === 'en',
  T = (es, en) => (EN ? en : es),
  LOC = EN ? 'en-GB' : 'es-ES';
export const nPlaces = (n) => n + ' ' + (EN ? (n === 1 ? 'place' : 'places') : n === 1 ? 'sitio' : 'sitios');
