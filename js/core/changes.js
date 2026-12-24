/** Change tracking for sync: what changed since the last save gets a new `updated` time. */

/** Content signature of a place, category or plan, ignoring bookkeeping fields. */
export const sig = (o) =>
  JSON.stringify(
    Object.keys(o)
      .filter((k) => k !== 'updated' && k[0] !== '_')
      .sort()
      .map((k) => [k, o[k]]),
  );

const TABLES = (d) => [
  ['p', d.places],
  ['c', d.cats],
  ['l', d.plans],
];

/** Stamps `updated` on what changed since the last save, so sync can keep the latest version. */
export function stamp(d, now = Date.now()) {
  const seen = d.sync.seen;
  d.cats.forEach((c, i) => (c.pos = i));
  for (const [t, rows] of TABLES(d)) {
    const live = new Set();
    for (const o of rows) {
      live.add(o.id);
      const prev = seen[t][o.id],
        s = sig(o);
      // Something new on this device keeps the time it was made (places) or loses to the cloud (0).
      if (prev === undefined) o.updated ??= t === 'p' ? o.created || 0 : 0;
      else if (prev !== s) o.updated = now;
      seen[t][o.id] = s;
    }
    for (const id in seen[t]) if (!live.has(id)) delete seen[t][id];
  }
}
