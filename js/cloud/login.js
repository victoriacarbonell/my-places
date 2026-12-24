/** The sign-in form: Google, or a username and password (see accounts.js). */

// The username and password form asks for Cloudflare Turnstile when js/config.js has its public
// site key (captcha); Supabase checks each answer with the secret key, set only in its dashboard.
import { $, toast } from '../core/dom.js';
import { LANG, T } from '../core/i18n.js';
import { saveUI, U } from '../core/store.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { MIN_NEW_PASS, MIN_PASS, normUser, userEmail, weakPassword } from './accounts.js';
import { mountCaptcha } from './captcha.js';
import { CFG, sb, session } from './client.js';

const CAPTCHA = typeof CFG.captcha === 'string' && /^[\w-]{10,100}$/.test(CFG.captcha) ? CFG.captcha : '';
// While the Google app is in "Testing", Google only lets in the accounts added as test users.
// Set to false once the app is published in Google Cloud, to hide the notice.
const GOOGLE_TESTING = true;

async function signInWithGoogle() {
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin + location.pathname },
  });
  if (error) toast(T('No se ha podido iniciar sesión', 'Could not sign in'));
}

const newAccountHTML =
  () => `<p class="hint" style="margin:6px 0 0">${T(`Al menos ${MIN_NEW_PASS} caracteres; mejor tres o cuatro palabras que solo tú relaciones («gato-tejado-lunes-azul»). Usuario: letras, números, punto, guion o guion bajo.`, `At least ${MIN_NEW_PASS} characters; better three or four words only you would connect (“cat-roof-monday-blue”). Username: letters, numbers, dot, dash or underscore.`)}</p>
    <div class="checks" style="margin-top:10px"><label><input type="checkbox" id="lg-ack"> ${T('La he apuntado: si la olvido, no se puede recuperar (no hay correo).', 'I have written it down: if I forget it, it cannot be recovered (there is no email).')}</label></div>`;

const submitText = (up) => (up ? T('Crear cuenta', 'Create account') : T('Entrar', 'Sign in'));

function formHTML(up) {
  return `<form id="lg-form" autocomplete="on">
    <input id="lg-user" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="30" placeholder="${T('Usuario', 'Username')}" aria-label="${T('Usuario', 'Username')}">
    ${up ? `<input id="lg-name" autocomplete="name" maxlength="60" placeholder="${T('Tu nombre (lo verán en las listas compartidas)', 'Your name (shown in shared lists)')}" aria-label="${T('Tu nombre', 'Your name')}">` : ''}
    <div class="pwrow"><input id="lg-pass" name="password" type="password" autocomplete="${up ? 'new-password' : 'current-password'}" placeholder="${T('Contraseña', 'Password')}" aria-label="${T('Contraseña', 'Password')}"><button type="button" class="btn" id="lg-show" aria-pressed="false">${T('Ver', 'Show')}</button></div>
    ${up ? newAccountHTML() : ''}
    <div id="lg-cap" class="captcha"></div>
    <button class="btn wide" id="lg-go" type="submit">${submitText(up)}</button>
  </form>`;
}

export function loginHTML() {
  const up = U.lgMode === 'up';
  return `<div id="lg-box"><button class="btn main" id="lg-google" style="width:100%">${T('Continuar con Google', 'Continue with Google')}</button>
    ${GOOGLE_TESTING ? `<p class="hint" style="margin:6px 0 0">${T('Con Google solo pueden entrar las cuentas que haya autorizado quien gestiona la app. Si no te deja, pídeselo o crea una cuenta con usuario y contraseña.', 'With Google, only the accounts allowed by whoever runs the app can sign in. If it does not let you in, ask them, or create an account with a username and password.')}</p>` : ''}
    <p class="orline"><span>${T('o con usuario y contraseña', 'or with a username and password')}</span></p>
    <div class="tog"><button type="button" data-lg="in" class="${up ? '' : 'on'}" aria-pressed="${!up}">${T('Entrar', 'Sign in')}</button><button type="button" data-lg="up" class="${up ? 'on' : ''}" aria-pressed="${up}">${T('Crear cuenta', 'Create account')}</button></div>
    ${formHTML(up)}
    <p class="hint">${T('Con Google y con usuario son cuentas distintas: entra siempre de la misma forma para ver tus sitios.', 'Google and a username are separate accounts: always sign in the same way to see your places.')}</p></div>`;
}

/** A message for the person; `field`: the id of the field to put the cursor in. */
class Refusal extends Error {
  constructor(message, field) {
    super(message);
    this.field = field;
  }
}

// What is wrong with the form before asking Supabase, if anything.
function check(q, up, user, pass) {
  if (!user)
    throw new Refusal(
      T(
        'El usuario debe tener de 3 a 30 letras o números (también vale punto, guion o guion bajo).',
        'The username must have 3 to 30 letters or numbers (dot, dash and underscore are fine too).',
      ),
      'lg-user',
    );
  const weak = up ? weakPassword(pass, user) : null;
  if (weak)
    throw new Refusal(
      T('Esa contraseña es fácil de adivinar. ', 'That password is easy to guess. ') + weak,
      'lg-pass',
    );
  if (!up && pass.length < MIN_PASS)
    throw new Refusal(
      T(
        `La contraseña debe tener al menos ${MIN_PASS} caracteres.`,
        `The password must have at least ${MIN_PASS} characters.`,
      ),
      'lg-pass',
    );
  if (up && !q('lg-ack').checked)
    throw new Refusal(
      T(
        'Marca que la has apuntado: si la olvidas, no se puede recuperar.',
        'Tick that you have written it down: if you forget it, it cannot be recovered.',
      ),
    );
}

// Supabase's answers that need explaining, first match wins.
const ERRORS = [
  {
    is: (code, msg) =>
      ['user_already_exists', 'email_exists'].includes(code) || /already registered/i.test(msg),
    text: () =>
      T(
        'Ese usuario ya existe. Elige otro, o entra si es tuyo.',
        'That username is taken. Choose another, or sign in if it is yours.',
      ),
    field: 'lg-user',
  },
  {
    is: (code, msg) => code === 'invalid_credentials' || /invalid login/i.test(msg),
    text: () => T('Usuario o contraseña incorrectos.', 'Wrong username or password.'),
    field: 'lg-pass',
  },
  {
    is: (code) => code === 'email_not_confirmed',
    text: () =>
      T(
        'Supabase pide confirmar el correo: desactiva «Confirm email» en Supabase.',
        'Supabase asks to confirm the email: turn off “Confirm email” in Supabase.',
      ),
  },
  {
    is: (code) => code === 'weak_password',
    text: () =>
      T(
        'Esa contraseña es demasiado fácil. Prueba con una más larga.',
        'That password is too easy. Try a longer one.',
      ),
    field: 'lg-pass',
  },
  {
    is: (code) => ['email_provider_disabled', 'signup_disabled'].includes(code),
    text: () =>
      T(
        'El acceso con usuario no está activado en Supabase (proveedor Email).',
        'Username sign-in is not turned on in Supabase (Email provider).',
      ),
  },
  {
    is: (code, msg) => code === 'captcha_failed' || /captcha/i.test(msg),
    text: () =>
      CAPTCHA
        ? T(
            'No se ha podido comprobar que no eres un robot. Vuelve a pulsar.',
            'Could not check that you are not a robot. Tap again.',
          )
        : T(
            'Supabase pide comprobar que no eres un robot, pero esta copia de la app no tiene la clave de Cloudflare Turnstile (captcha en js/config.js).',
            'Supabase asks for the “not a robot” check, but this copy of the app has no Cloudflare Turnstile key (captcha in js/config.js).',
          ),
  },
  {
    is: (code, msg, status) => status === 429 || code === 'over_request_rate_limit',
    text: () =>
      T(
        'Demasiados intentos seguidos. Espera un poco y vuelve a probar.',
        'Too many attempts in a row. Wait a little and try again.',
      ),
  },
];

/** Supabase's error as a Refusal. No error and no session: the account needs its email confirmed. */
function explain(error) {
  if (!error)
    return new Refusal(
      T(
        'La cuenta se ha creado, pero Supabase pide confirmar el correo. Desactiva «Confirm email» en Supabase (Authentication → Sign In / Providers → Email).',
        'The account was created, but Supabase asks to confirm the email. Turn off “Confirm email” in Supabase (Authentication → Sign In / Providers → Email).',
      ),
    );
  const code = error.code || '',
    msg = error.message || '';
  const known = ERRORS.find((e) => e.is(code, msg, error.status));
  if (known) return new Refusal(known.text(), known.field);
  return new Refusal(
    T('No se ha podido. ¿Tienes conexión?', 'That did not work. Are you online?') +
      (msg ? ' (' + msg.slice(0, 80) + ')' : ''),
  );
}

async function captchaToken(captcha) {
  try {
    return await captcha.token();
  } catch {
    throw new Refusal(
      T(
        'No se ha podido comprobar que no eres un robot. Revisa la conexión y vuelve a pulsar.',
        'Could not check that you are not a robot. Check your connection and tap again.',
      ),
    );
  }
}

// Creates the account or signs in. Resolves once there is a session; throws a Refusal if not.
async function attempt(q, up, captcha) {
  const user = normUser(q('lg-user').value),
    pass = q('lg-pass').value;
  check(q, up, user, pass);
  const token = await captchaToken(captcha);
  const options = token ? { captchaToken: token } : {};
  const email = userEmail(user);
  let r;
  try {
    r = up
      ? await sb.auth.signUp({
          email,
          password: pass,
          options: { data: { full_name: q('lg-name').value.trim().slice(0, 60) || user }, ...options },
        })
      : await sb.auth.signInWithPassword({ email, password: pass, options });
  } catch (err) {
    r = { error: { message: String(err) } };
  } finally {
    captcha.reset(); // each answer works only once
  }
  if (r.error || !r.data?.session) throw explain(r.error);
}

async function submit(q, captcha, redraw) {
  const up = U.lgMode === 'up',
    go = q('lg-go');
  go.disabled = true;
  go.textContent = T('Un momento…', 'One moment…');
  try {
    await attempt(q, up, captcha);
  } catch (e) {
    if (!(e instanceof Refusal)) throw e;
    go.disabled = false;
    go.textContent = submitText(up);
    toast(e.message, 4500);
    if (e.field) q(e.field)?.focus();
    return;
  }
  U.lgMode = 'in';
  saveUI();
  toast(up ? T('Cuenta creada', 'Account created') : T('Sesión iniciada', 'Signed in'));
  redraw();
}

// Safari on iPhone may refuse to change the type of a password field after offering a strong
// password, so the field is swapped for a new one with the same value.
function showPassword(q) {
  const old = q('lg-pass'),
    show = old.type === 'password',
    field = old.cloneNode();
  field.type = show ? 'text' : 'password';
  field.value = old.value;
  old.replaceWith(field);
  q('lg-show').textContent = show ? T('Ocultar', 'Hide') : T('Ver', 'Show');
  q('lg-show').setAttribute('aria-pressed', show);
}

/** root: the sheet holding loginHTML(); redraw: draws that sheet again (switching tabs or once signed in). */
export function wireLogin(root, redraw) {
  const q = (id) => root.querySelector('#' + id);
  const captcha = mountCaptcha(q('lg-cap'), CAPTCHA, LANG);
  q('lg-google').onclick = signInWithGoogle;
  for (const b of root.querySelectorAll('[data-lg]'))
    b.onclick = () => {
      if (U.lgMode === b.dataset.lg) return;
      U.lgMode = b.dataset.lg;
      saveUI();
      const user = q('lg-user').value;
      redraw();
      const field = q('lg-user');
      if (field) field.value = user; // keep what was typed
    };
  q('lg-show').onclick = () => showPassword(q);
  q('lg-form').onsubmit = (e) => {
    e.preventDefault();
    submit(q, captcha, redraw);
  };
}

/** Sign-in on its own sheet (from shared lists or an invite); then(): what to show once signed in. */
export function openLogin(then) {
  const draw = () => {
    if (session) return then ? then() : closeSheet();
    openSheet(
      `<h2>${T('Iniciar sesión', 'Sign in')}</h2><p class="sub">${T('Tus sitios personales siguen siendo solo tuyos.', 'Your own places stay yours only.')}</p>${loginHTML()}`,
      true,
    );
    wireLogin($('#sheet'), draw);
  };
  draw();
}
