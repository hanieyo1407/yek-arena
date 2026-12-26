// Serves the built website (apps/site/dist) on its own, with the game and the online service taken from a running server.
//
//   npm run build:site && npm run preview:site          http://localhost:8081
//   PORT=9000 SERVER=http://127.0.0.1:8080 npx tsx preview.ts
//
// This is for looking at the website while it is being made, and for testing the website hosted on its own, without the
// server of YEK! Arena. In production the server itself serves the website (SITE_DIR, see docs/DEPLOY.md), or any static
// host can serve this folder (see docs/WEBSITE.md).
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, request, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const here = import.meta.dirname, dist = resolve(here, process.env.DIST ?? 'dist');
const port = Number(process.env.PORT ?? 8081), server = (process.env.SERVER ?? 'http://127.0.0.1:8080').replace(/\/+$/, '');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};
if (!existsSync(join(dist, 'index.html'))) { console.error('Nothing has been built yet. Run:  npm run build:site'); process.exit(1); }
const proxy = (req: IncomingMessage, res: ServerResponse) => {
  const url = new URL(server), out = request({ hostname: url.hostname, port: url.port || 80, path: req.url, method: req.method, headers: { ...req.headers, host: url.host } }, (r) => { res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res); });
  out.on('error', () => { res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' }); res.end('The server of YEK! Arena is not answering at ' + server); });
  req.pipe(out);
};
createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? '/').split('?')[0]!);
  // The game and the online service come from the running server, so that the website can be tried with a real game behind it.
  if (path.startsWith('/api/') || path === '/api') return proxy(req, res);
  let file = join(dist, normalize(path).replace(/^(\.\.[/\\])+/, ''));
  try {
    if (existsSync(file) && statSync(file).isDirectory()) {
      if (!path.endsWith('/')) { res.writeHead(301, { location: `${path}/` }); return res.end(); }
      file = join(file, 'index.html');
    } else if (!existsSync(file) && !extname(file) && existsSync(`${file}/index.html`)) { res.writeHead(301, { location: `${path}/` }); return res.end(); }
    if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Not found'); }
  } catch { res.writeHead(400); return res.end('Bad request'); }
  const type = TYPES[extname(file)] ?? 'application/octet-stream';
  const cache = path.startsWith('/assets/') ? 'public, max-age=3600' : 'no-cache';
  res.writeHead(200, { 'content-type': type, 'cache-control': cache, 'x-content-type-options': 'nosniff' });
  createReadStream(file).pipe(res);
}).listen(port, '0.0.0.0', () => { console.log(`YEK! Arena website on http://localhost:${port}  (the game and the online service come from ${server})`); });
