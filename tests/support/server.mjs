// Serves a folder the way Vercel does: with the headers of vercel.json, CSP included.
//   node tests/support/server.mjs [folder] [port]   (port 0: any free port)
// For tests (TEST_API set) the CSP also lets the app reach the fake Supabase on that address.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../..', import.meta.url));
const root = resolve(process.argv[2] || repo);
const port = Number(process.argv[3] || process.env.PORT || 4173);
const api = process.env.TEST_API || '';
const { headers: rules } = JSON.parse(readFileSync(join(repo, 'vercel.json'), 'utf8'));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};
const matches = (source, path) => new RegExp('^' + source.replace(/\(\.\*\)/g, '.*') + '$').test(path);

function testPolicy(value) {
  if (!api) return value;
  return value
    .replace('; upgrade-insecure-requests', '')
    .replace('connect-src ', `connect-src ${api} `)
    .replace('img-src ', `img-src ${api} `);
}

function setHeaders(res, path) {
  for (const rule of rules) {
    if (!matches(rule.source, path)) continue;
    for (const { key, value } of rule.headers) {
      if (key === 'Strict-Transport-Security') continue; // plain http here
      res.setHeader(key, key === 'Content-Security-Policy' ? testPolicy(value) : value);
    }
  }
}

const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  setHeaders(res, pathname);
  const file = join(root, decodeURIComponent(pathname).replace(/\/$/, '/index.html'));
  if (!file.startsWith(root)) {
    res.statusCode = 403;
    return res.end();
  }
  try {
    const body = await readFile(file);
    res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream');
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.end('Not found');
  }
});
server.listen(port, () => console.log(`Serving ${root} on http://localhost:${server.address().port}`));
