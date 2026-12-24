/** Comparing names and tags the way people write them: ignoring capitals, accents and symbols. */

/** "Café  Pepe!" → "cafe pepe". */
export const normName = (s) =>
  (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Same place if most words of the shorter name appear in the longer one. */
export function sameName(a, b) {
  const x = normName(a),
    y = normName(b);
  if (!x || !y) return false;
  if (x.includes(y) || y.includes(x)) return true;
  const [short, long] = x.length < y.length ? [x, y] : [y, x];
  const words = short.split(' '),
    other = new Set(long.split(' '));
  return words.filter((w) => other.has(w)).length / words.length >= 0.6;
}

/** First character as people see it, so "🏳️‍🌈" or "👍🏽" count as one. */
export function firstChar(text) {
  const s = (text || '').trim();
  if (!s) return '';
  if (!Intl.Segmenter) return [...s][0];
  return [...new Intl.Segmenter().segment(s)][0].segment;
}

/** Plain order of two strings by their characters, as for ISO dates ('2026-05-01' < '2026-12-24'). */
export const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
