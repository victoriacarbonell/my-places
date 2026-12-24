/** What a new user starts with: the default place types, and empty data and choices. */

/** Version of the category data: see migrate.js. */
import { EN } from './i18n.js';

export const CATS_V = 3;

// A short starting set for new users; anyone can add their own types (e.g. "Tiendas vintage").
export const DEF_CATS = [
  { id: 'rest', name: 'Restaurantes', en: 'Restaurants', color: '#ef4444', emoji: '🍽️' },
  { id: 'cafe', name: 'Cafeterías y dulces', en: 'Cafés & sweets', color: '#a16207', emoji: '☕' },
  { id: 'bar', name: 'Bares', en: 'Bars', color: '#db2777', emoji: '🍸' },
  { id: 'tienda', name: 'Tiendas', en: 'Shops', color: '#c026d3', emoji: '🛍️' },
  { id: 'museo', name: 'Cultura y ocio', en: 'Culture & fun', color: '#4338ca', emoji: '🏛️' },
  { id: 'naturaleza', name: 'Aire libre', en: 'Outdoors', color: '#65a30d', emoji: '🌳' },
  { id: 'alojamiento', name: 'Alojamientos', en: 'Stays', color: '#334155', emoji: '🛏️' },
  { id: 'otro', name: 'Otros', en: 'Other', color: '#94a3b8', emoji: '📍' },
];
/** A default type as it is saved, named in the app's language. */
export const defaultCat = ({ en, ...c }) => ({ ...c, name: EN ? en : c.name });

/** Colours for new types, in the order they are offered. */
export const PALETTE = [
  '#e11d48',
  '#7c3aed',
  '#0d9488',
  '#ca8a04',
  '#9333ea',
  '#16a34a',
  '#dc2626',
  '#0284c7',
  '#d97706',
  '#4d7c0f',
];

/**
 * Cloud bookkeeping, per table (p places, c categories, l plans):
 * seen: content signature at the last save; pushed: signature last sent to the cloud;
 * up: photo keys known to be in the cloud; owner: the account the data belongs to.
 */
export const emptySync = () => ({
  owner: null,
  seen: { p: {}, c: {}, l: {} },
  pushed: { p: {}, c: {}, l: {} },
  up: {},
  last: 0,
});

// Default categories start with updated=0 so that, on first sign-in, the user's cloud versions win.
export const emptyData = () => ({
  places: [],
  plans: [],
  cats: DEF_CATS.map((c) => ({ ...defaultCat(c), updated: 0 })),
  catsV: CATS_V,
  sync: emptySync(),
});

export const uiDefaults = () => ({
  view: 'map',
  cats: [],
  tags: [],
  prices: [],
  minRate: 0,
  zone: 'all',
  status: 'all',
  sort: 'recent',
  q: '',
  mapStyle: 'soft',
  theme: 'auto',
});
