// Runs before the unit tests: the little of the browser that the pure modules read when they load.
const saved = new Map([['mis-sitios-ui-v1', JSON.stringify({ lang: 'es' })]]);
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k) => saved.get(k) ?? null,
    setItem: (k, v) => saved.set(k, String(v)),
    removeItem: (k) => saved.delete(k),
  },
});
