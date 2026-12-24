/*!
 * Mis sitios — Cloudflare Turnstile, the "not a robot" check that Supabase asks for when someone
 * creates a user or signs in with a username (it stops programs from filling the database with
 * fake users). Almost always it is invisible: it only shows a box to tick when Cloudflare is unsure.
 * Copyright (c) 2026 Victoria Carbonell Sánchez.
 * Licensed under the PolyForm Strict License 1.0.0. See LICENSE.
 *
 * Cloudflare's script is loaded only when the sign-in form opens, never on a normal visit.
 * Each answer (token) works once and for about five minutes, so the check is reset after
 * every attempt.
 */
(function () {
  const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  const WAIT_MS = 30000;
  let loading = null;

  /** Loads Cloudflare's script once. */
  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    loading =
      loading ||
      new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = SCRIPT;
        script.async = true;
        script.onload = () =>
          window.turnstile ? resolve(window.turnstile) : reject(new Error('no turnstile'));
        script.onerror = () => {
          loading = null; // try again next time, for example once there is connection
          script.remove();
          reject(new Error('turnstile did not load'));
        };
        document.head.append(script);
      });
    return loading;
  }

  /** Wakes everyone waiting for an answer, with the answer or with the failure. */
  function settle(state) {
    for (const { resolve, reject } of state.waiting) {
      if (state.failed) reject(new Error('captcha failed'));
      else resolve(state.answer);
    }
    state.waiting = [];
  }

  /** Draws Cloudflare's check in the box; its callbacks keep `state` up to date. */
  function render(turnstile, box, options, state) {
    if (!box.isConnected) return;
    state.widget = turnstile.render(box, {
      sitekey: options.siteKey,
      language: options.language || 'auto',
      theme: 'auto',
      size: 'flexible',
      appearance: 'interaction-only',
      callback: (token) => {
        Object.assign(state, { answer: token, failed: false });
        settle(state);
      },
      'expired-callback': () => {
        state.answer = '';
      },
      'error-callback': () => {
        Object.assign(state, { answer: '', failed: true });
        settle(state);
        return true; // handled here: Cloudflare need not log it
      },
    });
  }

  /** A promise for the next answer, rejected after WAIT_MS. */
  function nextAnswer(state) {
    state.failed = false;
    return new Promise((resolve, reject) => {
      const entry = { resolve, reject };
      state.waiting.push(entry);
      setTimeout(() => {
        if (!state.waiting.includes(entry)) return;
        state.waiting = state.waiting.filter((w) => w !== entry);
        reject(new Error('captcha timed out'));
      }, WAIT_MS);
    });
  }

  /**
   * Puts the check in a box. Returns { token, reset }; token() waits for Cloudflare's answer
   * and rejects if it cannot get one. With no site key (or no box) it does nothing and
   * token() gives ''.
   * @param {HTMLElement|null} box
   * @param {string} siteKey
   * @param {string} language 'es' or 'en'
   */
  window.mountCaptcha = function (box, siteKey, language) {
    if (!siteKey || !box) return { token: async () => '', reset() {} };
    box.replaceChildren();
    const state = { answer: '', failed: false, waiting: [], widget: null };
    const start = () =>
      loadTurnstile().then((turnstile) => {
        render(turnstile, box, { siteKey, language }, state);
        return turnstile;
      });
    let ready = start();
    ready.catch(() => {});
    return {
      async token() {
        // If Cloudflare could not be reached (no signal), pressing again tries once more.
        await ready.catch(() => (ready = start()));
        return state.answer || nextAnswer(state);
      },
      reset() {
        state.answer = '';
        ready.then((turnstile) => state.widget !== null && turnstile.reset(state.widget)).catch(() => {});
      },
    };
  };
})();
