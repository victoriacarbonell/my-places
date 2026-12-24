import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCSV } from '../../js/io/csv.js';

test('reads quoted fields, escaped quotes and both line ends', () => {
  const text = '\uFEFFTitle,Note\r\n"Bar ""El Sol""","uno, dos"\n"línea\nnueva",\n';
  assert.deepEqual(parseCSV(text), [
    ['Title', 'Note'],
    ['Bar "El Sol"', 'uno, dos'],
    ['línea\nnueva', ''],
  ]);
});

test('leaves out empty rows and keeps a last row with no line end', () => {
  assert.deepEqual(parseCSV('a,b\n\n , \nc,d'), [
    ['a', 'b'],
    ['c', 'd'],
  ]);
});

test('an unclosed quote runs to the end', () => {
  assert.deepEqual(parseCSV('"abc,def'), [['abc,def']]);
});
