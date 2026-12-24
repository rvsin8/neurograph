/** Serves the static export. Usage: node scripts/serve.ts [port] [directory] */
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const port = Number(process.argv[2] ?? process.env.PORT ?? 3000);
const root = resolve(process.argv[3] ?? 'out');
const TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

const find = (path: string): string | null => {
  for (const p of [path, `${path}.html`, join(path, 'index.html')]) {
    try {
      if (statSync(p).isFile()) return p;
    } catch {
      // Not there: try the next candidate.
    }
  }
  return null;
};

createServer((req, res) => {
  let file: string | null = null;
  try {
    const inside = join(root, normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://local').pathname)));
    if (inside.startsWith(root)) file = find(inside);
  } catch {
    // An address that cannot be decoded names no file.
  }
  if (!file) {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
    return;
  }
  const lasting = file.includes(`${join('_next', 'static')}`);
  res.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'cache-control': lasting ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  createReadStream(file).pipe(res);
}).listen(port, () => console.log(`NeuroGraph is at http://localhost:${port}`));
