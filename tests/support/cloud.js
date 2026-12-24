// The cloud for the tests: the app talks to TEST_API as if it were Supabase.
//  - /rest/v1  → the real PostgREST (POSTGREST_URL) on Postgres with supabase/schema.sql, so
//                Row Level Security is the real one;
//  - /auth/v1  → a small fake of Supabase Auth: username sign-up and sign-in, with the
//                "not a robot" check required like the real project;
//  - /storage  → not available (photo upload is not covered here).
// Each test makes its own people, so tests can run in parallel on the same database.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { TEST_API } from '../../playwright.config.js';

export const POSTGREST = process.env.POSTGREST_URL || '';
export const SECRET = process.env.PGRST_JWT_SECRET || 'test-secret-test-secret-test-secret-1234';
const ANON = jwt.sign({ role: 'anon' }, SECRET);
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
  'access-control-expose-headers': '*',
};

/** Runs SQL as the database owner (PG* environment variables say where). */
export function sql(query) {
  return execFileSync(
    'psql',
    ['-X', '-tAq', '-v', 'ON_ERROR_STOP=1', '-d', process.env.TEST_DB || 'mis_sitios_test', '-c', query],
    {
      encoding: 'utf8',
    },
  ).trim();
}

/** A new person in auth.users. */
export function createUser(name) {
  const user = {
    id: randomUUID(),
    name,
    email: `${name.toLowerCase()}.${Date.now()}@usuarios.mis-sitios.example`,
  };
  sql(`insert into auth.users (id, email) values ('${user.id}', '${user.email}')`);
  return user;
}

/** A session for `user`, as Supabase Auth would return it. */
export function session(user) {
  const exp = Math.floor(Date.now() / 1000) + 86400;
  const meta = { full_name: user.name };
  const token = jwt.sign(
    {
      sub: user.id,
      role: 'authenticated',
      aud: 'authenticated',
      email: user.email,
      user_metadata: meta,
      exp,
    },
    SECRET,
  );
  return {
    access_token: token,
    token_type: 'bearer',
    expires_in: 86400,
    expires_at: exp,
    refresh_token: 'refresh',
    user: {
      id: user.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: user.email,
      user_metadata: meta,
      app_metadata: { provider: 'email' },
    },
  };
}

const json = (route, status, body) =>
  route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(body) });

const authError = (route, status, code, msg) => json(route, status, { code: status, error_code: code, msg });

function signUp(route, body, accounts) {
  if (accounts.has(body.email))
    return authError(route, 422, 'user_already_exists', 'User already registered');
  const user = { ...createUser(body.data?.full_name || 'User'), email: body.email, password: body.password };
  sql(`update auth.users set email = '${body.email.replace(/'/g, "''")}' where id = '${user.id}'`);
  accounts.set(body.email, user);
  return json(route, 200, session(user));
}

function signIn(route, body, accounts) {
  const user = accounts.get(body.email);
  if (!user || user.password !== body.password) {
    return authError(route, 400, 'invalid_credentials', 'Invalid login credentials');
  }
  return json(route, 200, session(user));
}

/** Answers /auth/v1 like Supabase Auth with CAPTCHA protection on. Returns the log of calls. */
function fakeAuth(accounts) {
  const calls = [];
  const usedTokens = new Set();
  const handler = async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const { pathname, search } = new URL(req.url());
    const body = req.postDataJSON() || {};
    calls.push({ path: pathname + search, body });
    const isSignUp = pathname.endsWith('/signup');
    const isSignIn = pathname.endsWith('/token') && search.includes('grant_type=password');
    if (!isSignUp && !isSignIn)
      return route.fulfill({ status: pathname.endsWith('/logout') ? 204 : 404, headers: CORS });
    // Each answer of the "not a robot" check is good for one request only.
    const captcha = body.gotrue_meta_security?.captcha_token;
    if (!captcha || usedTokens.has(captcha)) {
      return authError(route, 400, 'captcha_failed', 'captcha protection: request disallowed');
    }
    usedTokens.add(captcha);
    return isSignUp ? signUp(route, body, accounts) : signIn(route, body, accounts);
  };
  return { calls, handler };
}

/**
 * A stand-in for Cloudflare Turnstile: answers soon with a new token each time. A test can set
 * window.__tsHold to keep it thinking, and call window.__tsPass() to let it answer.
 */
const TURNSTILE = `(() => {
  let n = 0;
  const answer = () => window.__turnstile.callback('token-' + ++n);
  window.__tsPass = answer;
  window.turnstile = {
    render(box, options) {
      window.__turnstile = options;
      box.dataset.appearance = options.appearance;
      if (!window.__tsHold) setTimeout(answer);
      return 'widget-1';
    },
    reset() {
      if (!window.__tsHold) setTimeout(answer);
    },
  };
})();`;

/**
 * Connects `context` to the test cloud. With `as`, the app starts signed in as that person.
 * Returns { calls } with the requests made to the fake Auth.
 */
export async function useCloud(context, { as, accounts = new Map() } = {}) {
  await context.route('**/js/config.js', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `window.MIS_SITIOS_CONFIG = ${JSON.stringify({ supabaseUrl: TEST_API, supabaseKey: ANON, captcha: '1x00000000000000000000AA' })};`,
    }),
  );
  await context.route(/challenges\.cloudflare\.com\/turnstile/, (r) =>
    r.fulfill({ contentType: 'text/javascript', body: TURNSTILE }),
  );
  await context.route(`${TEST_API}/rest/v1/**`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    try {
      const response = await route.fetch({ url: req.url().replace(`${TEST_API}/rest/v1`, POSTGREST) });
      await route.fulfill({ response, headers: { ...response.headers(), ...CORS } });
    } catch (e) {
      // The test closed the page (or a second device) while a sync was on its way: nothing to answer.
      if (!/disposed|closed/i.test(e.message)) throw e;
    }
  });
  const auth = fakeAuth(accounts);
  await context.route(`${TEST_API}/auth/v1/**`, auth.handler);
  await context.route(`${TEST_API}/storage/v1/**`, (r) =>
    r.fulfill({ status: 404, headers: CORS, body: '{}' }),
  );
  if (as) {
    await context.addInitScript((s) => {
      if (!localStorage.getItem('sb-localhost-auth-token'))
        localStorage.setItem('sb-localhost-auth-token', JSON.stringify(s));
    }, session(as));
  }
  return { calls: auth.calls };
}
