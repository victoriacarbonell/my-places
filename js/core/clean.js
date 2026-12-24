/** Checking values that come from someone else (a shared link or list) before using them. */

/** A string, trimmed and at most `max` characters long; anything else is ''. */
export const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** A finite number between `lo` and `hi`; anything else is null. */
export const num = (v, lo, hi) =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null;

/** A date as YYYY-MM-DD; anything else is ''. */
export const isoDay = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');

/** Up to 15 tags, of at most 30 characters each. */
export const cleanTags = (v) =>
  (Array.isArray(v) ? v : [])
    .slice(0, 15)
    .map((t) => str(t, 30))
    .filter(Boolean);

/** { lat, lng } if both are valid coordinates, else both null. */
export function cleanPoint(lat, lng) {
  const y = num(lat, -90, 90),
    x = num(lng, -180, 180);
  return y != null && x != null ? { lat: y, lng: x } : { lat: null, lng: null };
}
