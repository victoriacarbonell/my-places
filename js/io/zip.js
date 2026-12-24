/** A minimal .zip reader (stored or deflated entries), enough for a Google Takeout export. */
const END = 0x06054b50,
  ENTRY = 0x02014b50,
  STORED = 0,
  DEFLATED = 8;

// The "end of central directory" record is in the last 64 KB + 22 bytes.
function findEnd(v) {
  const last = v.byteLength - 22;
  for (let i = last; i >= Math.max(0, last - 65535); i--) if (v.getUint32(i, true) === END) return i;
  throw new Error('zip');
}

/** The entries of the central directory: { name, method, size, offset of the local header }. */
function* entries(buf) {
  const v = new DataView(buf),
    dec = new TextDecoder(),
    end = findEnd(v);
  let o = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    if (v.getUint32(o, true) !== ENTRY) throw new Error('zip');
    const nameLength = v.getUint16(o + 28, true);
    yield {
      name: dec.decode(new Uint8Array(buf, o + 46, nameLength)),
      method: v.getUint16(o + 10, true),
      size: v.getUint32(o + 20, true),
      header: v.getUint32(o + 42, true),
    };
    o += 46 + nameLength + v.getUint16(o + 30, true) + v.getUint16(o + 32, true);
  }
}

async function contents(buf, { method, size, header }) {
  const v = new DataView(buf);
  const start = header + 30 + v.getUint16(header + 26, true) + v.getUint16(header + 28, true);
  const data = new Uint8Array(buf, start, size);
  if (method === STORED) return data;
  const inflated = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(inflated).arrayBuffer());
}

/** The text files in the zip whose names match `wanted`: [{ name, text }]. Throws if it is not a zip. */
export async function unzip(buf, wanted = /\.(csv|json)$/i) {
  const dec = new TextDecoder(),
    out = [];
  for (const entry of entries(buf)) {
    if (!wanted.test(entry.name) || (entry.method !== STORED && entry.method !== DEFLATED)) continue;
    out.push({ name: entry.name, text: dec.decode(await contents(buf, entry)) });
  }
  return out;
}
