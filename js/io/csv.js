/** A CSV reader (RFC 4180: quoted fields, "" for a quote, CRLF or LF line ends). */

// The quoted part that starts after the quote at t[start - 1]: [its text, the index after its closing quote].
function readQuoted(t, start) {
  let text = '',
    i = start;
  for (; i < t.length; i++) {
    if (t[i] !== '"') text += t[i];
    else if (t[i + 1] === '"') text += t[++i];
    else return [text, i + 1];
  }
  return [text, i]; // no closing quote: up to the end
}

/** The rows of `text`, each an array of fields. Empty rows are left out. */
export function parseCSV(text) {
  const t = text.replace(/^\uFEFF/, ''),
    rows = [];
  let row = [],
    field = '',
    i = 0;
  while (i < t.length) {
    const ch = t[i++];
    if (ch === '"') {
      const [quoted, next] = readQuoted(t, i);
      field += quoted;
      i = next;
    } else if (ch === ',' || ch === '\n' || ch === '\r') {
      row.push(field);
      field = '';
      if (ch === ',') continue;
      if (ch === '\r' && t[i] === '\n') i++;
      rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows.filter((r) => r.some((x) => x.trim()));
}
