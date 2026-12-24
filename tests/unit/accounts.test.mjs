import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normUser, userEmail, userOf, weakPassword } from '../../js/cloud/accounts.js';

test('weakPassword refuses short, common, repeated and guessable passwords', () => {
  assert.match(weakPassword('corta123', 'ana'), /al menos 10/);
  assert.match(weakPassword('Contraseña123', 'ana'), /primeras que prueba/);
  assert.match(weakPassword('zzzzzzzzzzzz', 'ana'), /repetido/);
  assert.match(weakPassword('3456789012', 'ana'), /números seguidos/);
  assert.match(weakPassword('soy-carla-2026', 'carla'), /usuario/);
  assert.equal(weakPassword('paseo-del-rio-azul', 'carla'), null);
});

test('normUser keeps valid usernames, simplified', () => {
  assert.equal(normUser('  Ana García '), 'ana.garcia');
  assert.equal(normUser('ab'), null);
  assert.equal(normUser('-ana'), null);
  assert.equal(normUser('ana@mail'), null);
});

test('userOf gives the username of accounts made here only', () => {
  assert.equal(userOf({ email: userEmail('ana') }), 'ana');
  assert.equal(userOf({ email: 'ana@gmail.com' }), '');
  assert.equal(userOf(null), '');
});
