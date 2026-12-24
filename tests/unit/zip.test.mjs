import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { unzip } from '../../js/io/zip.js';
import { takeoutLists } from '../../js/io/takeout.js';

// A .zip with the files given, `deflate` ones compressed and the others stored.
function makeZip(files) {
  const locals = [],
    central = [];
  let offset = 0;
  for (const { name, text, deflate } of files) {
    const raw = Buffer.from(text),
      data = deflate ? deflateRawSync(raw) : raw,
      fileName = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(deflate ? 8 : 0, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(fileName.length, 28);
    entry.writeUInt32LE(offset, 42);
    locals.push(local, fileName, data);
    central.push(entry, fileName);
    offset += 30 + fileName.length + data.length;
  }
  const dir = Buffer.concat(central),
    end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  const zip = Buffer.concat([...locals, dir, end]);
  return zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.length);
}

test('unzip reads stored and deflated text files, and skips the rest', async () => {
  const zip = makeZip([
    { name: 'Takeout/Saved/Bares.csv', text: 'Title,URL\nBar Pepe,https://x', deflate: true },
    { name: 'Takeout/Saved/foto.jpg', text: 'not text' },
    { name: 'Takeout/Saved/Saved Places.json', text: '{"features":[]}' },
  ]);
  assert.deepEqual(await unzip(zip), [
    { name: 'Takeout/Saved/Bares.csv', text: 'Title,URL\nBar Pepe,https://x' },
    { name: 'Takeout/Saved/Saved Places.json', text: '{"features":[]}' },
  ]);
});

test('unzip refuses what is not a zip', async () => {
  await assert.rejects(unzip(new ArrayBuffer(100)), /zip/);
});

test('takeoutLists reads the CSV lists and the saved places, and ignores other files', async () => {
  const csv =
    'Título,Nota,URL,Comentario\nBar Pepe,Las bravas,"https://www.google.com/maps/place/Bar+Pepe/@40.1,-3.2,17z",Ir en verano\n';
  const json = JSON.stringify({
    type: 'FeatureCollection',
    features: [
      {
        geometry: { coordinates: [-3.7, 40.4] },
        properties: { location: { name: 'Museo', address: 'Paseo 1' } },
      },
      { geometry: { coordinates: [0, 0] }, properties: { Title: 'Sin sitio' } },
      { properties: { location: {} } },
    ],
  });
  const file = (name, text) => ({ name, text: async () => text });
  const lists = await takeoutLists([
    {
      name: 'takeout.zip',
      arrayBuffer: async () => makeZip([{ name: 'Saved/Favoritos.csv', text: csv, deflate: true }]),
    },
    file('Saved Places.json', json),
    file('notes.json', '{"a":1}'),
  ]);
  assert.deepEqual(lists, [
    {
      name: 'Favoritos',
      items: [
        {
          name: 'Bar Pepe',
          note: 'Las bravas\nIr en verano',
          url: 'https://www.google.com/maps/place/Bar+Pepe/@40.1,-3.2,17z',
          lat: 40.1,
          lng: -3.2,
          address: '',
        },
      ],
    },
    {
      name: 'Saved Places',
      items: [
        { name: 'Museo', note: '', url: '', lat: 40.4, lng: -3.7, address: 'Paseo 1' },
        { name: 'Sin sitio', note: '', url: '', lat: null, lng: null, address: '' },
      ],
    },
  ]);
});
