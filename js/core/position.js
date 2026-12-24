/** Where you are (`me`, once the device says so) and distances, in km. */
import { LOC } from './i18n.js';

export let me = null;
export const setMe = (p) => {
  me = p;
};
export function dist(a, b) {
  const r = (x) => (x * Math.PI) / 180,
    R = 6371,
    dl = r(b.lat - a.lat),
    dn = r(b.lng - a.lng);
  const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const dd = (p) => (me && p.lat != null ? dist(me, p) : Infinity);
/** A distance for people: metres under 1 km, one decimal under 10 km, in the app's language. */
export function fmtD(km) {
  if (km < 1) return Math.round(km * 1000) + ' m';
  const digits = km < 10 ? 1 : 0;
  return km.toLocaleString(LOC, { minimumFractionDigits: digits, maximumFractionDigits: digits }) + ' km';
}
