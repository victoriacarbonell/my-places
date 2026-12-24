/*
 * Accounts with a username and a password, next to Google (as in Mis loterías). There is no
 * email: the username becomes a made-up address on a reserved domain that never receives mail,
 * so Supabase can tell taken usernames apart and slow down guessing. In Supabase, the Email
 * provider must be on and "Confirm email" off. Without email a forgotten password cannot be
 * reset: the account is lost (the places stay on the phone). A username account and a Google
 * account are two different accounts, even for the same person.
 */
import { T } from '../core/i18n.js';

const USER_DOMAIN = 'usuarios.mis-sitios.example'; // .example is reserved: it never receives mail
export const MIN_PASS = 8; // what older accounts may have: still accepted to sign in
export const MIN_NEW_PASS = 10; // for new accounts

const COMMON_PASSWORDS = new Set([
  '1234567890',
  '0123456789',
  '9876543210',
  '12345678910',
  '123456789a',
  'a123456789',
  '1q2w3e4r5t',
  'qwertyuiop',
  'asdfghjkl',
  'asdfghjklñ',
  'zxcvbnm123',
  'qwerty1234',
  'password',
  'password1',
  'password12',
  'password123',
  'contrasena',
  'contrasena1',
  'contrasena123',
  'micontrasena',
  'iloveyou12',
  'tequiero123',
  'abcdefghij',
  'abc1234567',
  'missitios',
  'missitios1',
  'missitios123',
  'myplaces123',
  'restaurante',
  'madrid2026',
  'realmadrid',
  'realmadrid1',
  'barcelona1',
  'futbol1234',
  'princesa12',
  'mariposa12',
  'superman12',
]);

const plain = (t) =>
  String(t ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const isDigitRun = (t) =>
  /^\d+$/.test(t) && ('01234567890123456789'.includes(t) || '98765432109876543210'.includes(t));

/**
 * Why a new password is too easy to guess, in words for the person, or null if it is fine:
 * long enough, not a well-known one, not the username, not one repeated character or a run of digits.
 */
export function weakPassword(password, user) {
  const t = String(password ?? '');
  if (t.length < MIN_NEW_PASS)
    return T(
      `Debe tener al menos ${MIN_NEW_PASS} caracteres.`,
      `It must have at least ${MIN_NEW_PASS} characters.`,
    );
  const p = plain(t);
  if (COMMON_PASSWORDS.has(p))
    return T(
      'Es de las primeras que prueba quien intenta adivinarlas. Elige otra.',
      'It is one of the first ones people try when guessing. Choose another.',
    );
  if (user && p.includes(user.toLowerCase()))
    return T('No puede llevar dentro tu usuario.', 'It cannot contain your username.');
  if (/^(.)\1+$/.test(p))
    return T('No puede ser el mismo carácter repetido.', 'It cannot be one character repeated.');
  if (isDigitRun(p))
    return T('No puede ser una serie de números seguidos.', 'It cannot be a run of consecutive digits.');
  return null;
}

/** The username as stored (lower case, no accents, dots for spaces), or null if it is not valid. */
export function normUser(text) {
  const n = plain(String(text ?? '').trim()).replace(/\s+/g, '.');
  return /^[a-z0-9][a-z0-9._-]{2,29}$/.test(n) ? n : null;
}

export const userEmail = (user) => user + '@' + USER_DOMAIN;

/** The username of an account made here, or '' for a Google account. */
export function userOf(account) {
  const email = account?.email || '';
  return email.endsWith('@' + USER_DOMAIN) ? email.slice(0, -USER_DOMAIN.length - 1) : '';
}
