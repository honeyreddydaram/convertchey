// A small local web server for this folder: node tools/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
export function serve(port) {
  const s = createServer(async (q, r) => {
    try {
      const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = normalize(join(root, p.endsWith('/') ? p + 'index.html' : p));
      if (!f.startsWith(root) || f.slice(root.length).split(sep).some((x) => x.startsWith('.'))) throw 0;
      const body = await readFile(f);
      r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' }); r.end(body);
    } catch { r.writeHead(404); r.end('Not found'); }
  });
  return new Promise((ok, no) => s.once('error', no).listen(port, '127.0.0.1', () => ok(s)));
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) { const port = +process.argv[2] || 8700; await serve(port); console.log(`Open http://localhost:${port}`); }
