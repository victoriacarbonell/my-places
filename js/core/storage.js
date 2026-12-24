/**
 * Reading and writing JSON in localStorage. The browser can refuse (storage full, or blocked in
 * some private modes), so nothing here throws: reads give null and writes say whether they worked.
 */
export const KEY = 'mis-sitios-v1'; // places, types and plans
export const UIKEY = 'mis-sitios-ui-v1'; // view, filters and other choices made on this device
export const SKEY = 'mis-sitios-shared-v1'; // a copy of the shared lists, to show them offline

/** The value saved under `key`, or null if there is none or it cannot be read. */
export function load(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

/** Saves `value` under `key`. Returns false if the browser refused. */
export function persist(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Removes what is saved under `key`, if the browser lets it. */
export function forget(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing could be read from storage either, so there is nothing left to remove.
  }
}
