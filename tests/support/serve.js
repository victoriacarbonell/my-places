// Serves a folder on a free port for one test, with the headers of vercel.json.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SERVER = fileURLToPath(new URL('./server.mjs', import.meta.url));

/** Starts serving `folder`; resolves to { url, stop }. */
export function serve(folder) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVER, folder, '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
    child.on('error', reject);
    child.stdout.on('data', (chunk) => {
      const port = String(chunk).match(/localhost:(\d+)/)?.[1];
      if (port) resolve({ url: `http://localhost:${port}`, stop: () => child.kill() });
    });
  });
}
