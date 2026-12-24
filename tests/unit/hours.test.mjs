import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openState, parseHours } from '../../js/core/hours.js';

// Monday 1 June 2026 (local time), at hh:mm, plus `days`.
const at = (hh, mm = 0, days = 0) => new Date(2026, 5, 1 + days, hh, mm);
const place = (hours) => ({ hours });

test('parseHours reads days, ranges, several spans and "off"', () => {
  const week = parseHours('Mo-Fr 09:00-14:00,17:00-20:00; Sa 10:00-14:00; Su off');
  assert.deepEqual(week[0], [
    [540, 840],
    [1020, 1200],
  ]);
  assert.deepEqual(week[5], [[600, 840]]);
  assert.deepEqual(week[6], []);
});

test('parseHours: 24/7, later rules win, and what it cannot read is null', () => {
  assert.deepEqual(parseHours('24/7')[3], [[0, 1440]]);
  assert.deepEqual(parseHours('Mo-Su 10:00-20:00; We off')[2], []);
  assert.equal(parseHours('Jan-Mar Mo 10:00-12:00'), null);
  assert.equal(parseHours('sunrise-sunset'), null);
  assert.equal(parseHours(''), null);
});

test('openState says when it closes or opens next', () => {
  const p = place('Mo-Fr 09:00-14:00,17:00-20:00; Sa 10:00-14:00; Su off');
  assert.deepEqual(openState(p, at(10)), { open: true, text: 'Abierto · cierra a las 14:00' });
  assert.deepEqual(openState(p, at(15)), { open: false, text: 'Cerrado · abre a las 17:00' });
  assert.deepEqual(openState(p, at(21)), { open: false, text: 'Cerrado · abre mañana a las 09:00' });
  assert.deepEqual(openState(p, at(15, 0, 5)), { open: false, text: 'Cerrado · abre el lunes a las 09:00' });
  assert.equal(openState(place('nonsense')), null);
});

test('openState handles times past midnight and all-day opening', () => {
  const bar = place('Fr 20:00-02:00');
  assert.equal(openState(bar, at(1, 0, 5)).open, true); // Saturday 01:00, still Friday night
  assert.equal(openState(place('24/7'), at(3)).text, 'Abierto 24 horas');
});
