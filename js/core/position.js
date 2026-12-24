/** Where you are (`me`, once the device says so) and distances, in km. */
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
export const fmtD = (k) =>
  k < 1
    ? Math.round(k * 1000) + ' m'
    : (k < 10 ? k.toFixed(1) : Math.round(k)).toString().replace('.', ',') + ' km';
