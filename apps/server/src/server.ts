import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { Hub, HubError, type Pace } from '@yek/net';
import { WebSocketServer } from 'ws';
import { userByToken } from './accounts.ts';
import { areFriends, friendIds, handleApi, mayEnterChallenge, teamRef } from './api.ts';
import { migrate, openDb } from './db.ts';
import { localStore, redisStore } from './limits.ts';
import { recordMatch, recordTourney, saveTourney } from './results.ts';

export interface ServerOptions {
  databaseUrl: string; redisUrl?: string; port: number; host?: string;
  /** The built web client. Served at the top address, or under /play/ when there is a website. */
  staticDir?: string;
  /** The built website. It is at the top address and the game below it. Needs `staticDir`. See docs/WEBSITE.md. */
  siteDir?: string;
  /**
   * Where this server is known from outside, such as `https://play.example.org`. When it is set and the request came in
   * under another name, the answer points there. This is for the website, which keeps the progress of the game under one
   * name only: two names would be two different games. Empty: any name is answered, as before.
   */
  publicUrl?: string;
  trustProxy?: boolean; pace?: Partial<Pace>; migrationsDir?: string; rate?: number;
}
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.avif': 'image/avif', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8' };
/** Content-Security-Policy of the game. Images and connections may go to the online server as well, when the game is shown on another address. */
export const GAME_POLICY = "default-src 'self'; img-src 'self' data: https: http:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss: https: http:; object-src 'none'; base-uri 'none'";
/** The website loads nothing but its own files. It may ask an online server for its figures and GitHub for the releases, and it may show the game of its own address inside a frame. */
export const SITE_POLICY = "default-src 'self'; img-src 'self' data:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' https: wss:; object-src 'none'; base-uri 'self'; form-action 'none'; frame-src 'self'; frame-ancestors 'self'";
/** A public address that can be used, without its closing slash; empty when the text is not one. */
export const cleanPublicUrl = (v: string | undefined) => { const t = (v ?? '').trim().replace(/\/+$/, ''); return /^https?:\/\/[^\s/?#]+\/?$/.test(t) ? t : ''; };

/** Serves the built web client (`site` false) or the website (`site` true). Unknown paths of the game get its index.html because it does its own routing; on the website they are a plain 404. */
export function serveStatic(dir: string, url: URL, req: IncomingMessage, res: ServerResponse, site = false) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; res.end(); return; }
  let path = '/'; try { path = normalize(decodeURIComponent(url.pathname)); } catch { /* falls back to the index */ }
  let file = join(dir, path);
  // A page of the website is a folder with an index.html in it, and its address ends in a slash.
  if (site && file.startsWith(dir) && existsSync(file) && statSync(file).isDirectory()) {
    if (!url.pathname.endsWith('/')) { res.statusCode = 308; res.setHeader('Location', `${url.pathname}/${url.search}`); res.setHeader('Cache-Control', 'no-store'); res.end(); return; }
    file = join(file, 'index.html');
  }
  if (!file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) { if (site) { res.statusCode = 404; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end('Not found'); return; } file = join(dir, 'index.html'); }
  if (!existsSync(file)) { res.statusCode = 404; res.end('Run "npm run build" first'); return; }
  const immutable = path.startsWith('/assets/'), ext = extname(file);
  res.setHeader('Content-Type', TYPES[ext] ?? 'application/octet-stream');
  // The game gives its files new names on every build. The website keeps its names and is rebuilt in place, so there only its pictures and fonts are kept for a while.
  res.setHeader('Cache-Control', !site && immutable ? 'public, max-age=31536000, immutable' : site && immutable && ext !== '.js' && ext !== '.css' ? 'public, max-age=3600' : 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', site ? 'strict-origin-when-cross-origin' : 'no-referrer'); res.setHeader('Content-Security-Policy', site ? SITE_POLICY : GAME_POLICY);
  if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res);
}

export async function startServer(o: ServerOptions) {
  const db = openDb(o.databaseUrl); db.on('error', (e) => console.error('postgres:', e.message));
  const ran = await migrate(db, o.migrationsDir); if (ran.length) console.log('migrations applied:', ran.join(', '));
  const store = o.redisUrl ? redisStore(o.redisUrl) : localStore(db);
  let dirty = false, saving = Promise.resolve(); const last = new Map<string, string>();
  const hub = new Hub({
    mode: 'online', hostName: 'YEK! Arena', onChange: () => { dirty = true; }, ...(o.pace ? { pace: o.pace } : {}), ...(o.rate ? { rate: o.rate } : {}),
    hooks: {
      async authenticate(h) { const u = await userByToken(db, h.token ?? ''); if (!u) throw new HubError('AUTH', 'Your session has expired. Sign in again.'); return { pid: u.id, name: u.username, avatar: u.avatar, frame: u.frame, rating: u.rating }; },
      result: (room, result, forfeits) => recordMatch(db, room, result, forfeits),
      tourneyChanged: (t) => { saveTourney(db, t).catch((e) => console.error('tournament not saved', e)); },
      tourneyEnded: (t) => recordTourney(db, t).catch((e) => console.error('tournament not recorded', e)),
      presence: (pid, activity) => { if (last.get(pid) === activity) return; if (activity === 'offline') last.delete(pid); else last.set(pid, activity); friendIds(db, pid).then((ids) => { for (const id of ids) hub.push(id, { t: 'social' }); }).catch(() => {}); },
      canInvite: (a, b) => areFriends(db, a, b), team: (pid, id) => teamRef(db, pid, id), mayEnterChallenge: (pid, id) => mayEnterChallenge(db, pid, id),
      async mayQueue(pid, mode) { if (mode.ranked && !(await db.query('SELECT 1 FROM users WHERE id = $1 AND password_hash IS NOT NULL', [pid])).rowCount) throw new HubError('GUEST', 'Create an account to play ranked matches'); },
    },
  });
  const saved = await store.loadHub(10 * 60_000).catch(() => null); if (saved) { hub.restore(saved); console.log(`resumed ${saved.rooms.length} rooms and ${saved.tourneys.length} tournaments`); }
  const flush = () => { if (!dirty) return saving; dirty = false; return (saving = store.saveHub(hub.snapshot()).catch((e) => console.error('rooms not saved', e))); };
  const timer = setInterval(() => void flush(), 2000);

  // Only the last address was written by our own proxy. Everything before it can be made up by the client.
  const ipOf = (req: IncomingMessage) => (o.trustProxy && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)!.trim()) || req.socket.remoteAddress || '?';
  // The website is at the top address and the game below it, under /play/. Without a website the game is at the top, as in the apps.
  const siteDir = o.siteDir && o.staticDir && existsSync(join(o.siteDir, 'index.html')) ? o.siteDir : '', siteFile = new Set(siteDir ? ['robots.txt', 'sitemap.xml'] : []), gameFile = new Set(o.staticDir && !siteDir ? ['robots.txt', 'sitemap.xml'] : []);
  const pub = cleanPublicUrl(o.publicUrl), pubHost = pub ? new URL(pub).host.toLowerCase() : '', bare = pubHost.replace(/^www\./, '');
  const localHost = (h: string) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(h) || h.endsWith('.localhost');
  const onPublic = (req: IncomingMessage) => { const h = String(req.headers['x-forwarded-host'] ?? '').split(',')[0]!.trim().toLowerCase() || String(req.headers.host ?? '').toLowerCase(); return !h || h === pubHost || (siteDir && !localHost(h) && h.replace(/^www\./, '') === bare); };
  const http = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x'), path = url.pathname, named = path.slice(1);
    if (path.startsWith('/api/')) void handleApi({ db, hub, store, ip: ipOf(req) }, req, res, url);
    // Another name than the public one: send the visitor there. A website does the same for www and the bare name.
    else if (pub && req.method === 'GET' && !onPublic(req)) { res.statusCode = 308; res.setHeader('Location', pub + (req.url ?? '/')); res.setHeader('Cache-Control', 'no-store'); res.end(); }
    else if (siteDir && siteFile.has(named) && !/^\/play(\/|$)/.test(path)) serveStatic(siteDir, url, req, res, true);
    else if (gameFile.has(named)) serveStatic(o.staticDir!, url, req, res);
    // The game lives under /play/ when there is a website, so the address is shortened before its files are looked for.
    else if (o.staticDir && (path === '/play' || path.startsWith('/play/'))) { if (path === '/play') { res.statusCode = 308; res.setHeader('Location', '/play/'); res.end(); } else { const inner = new URL(url); inner.pathname = path.slice('/play'.length) || '/'; serveStatic(o.staticDir, inner, req, res); } }
    else if (o.staticDir && !siteDir) serveStatic(o.staticDir, url, req, res);
    else if (siteDir) serveStatic(siteDir, url, req, res, true);
    else { res.statusCode = 404; res.end(); }
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16_384, perMessageDeflate: { threshold: 1024 } }), perIp = new Map<string, number>();
  http.on('upgrade', (req, socket, head) => {
    const ip = ipOf(req), n = perIp.get(ip) ?? 0;
    if (new URL(req.url ?? '/', 'http://x').pathname !== '/ws' || n >= 50) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => {
      perIp.set(ip, n + 1); const side = hub.attach({ send: (t) => ws.send(t), close: () => ws.close() });
      ws.on('message', (d, binary) => { if (binary) ws.close(1003); else void side.receive(d.toString()); }); ws.on('error', () => ws.terminate());
      ws.on('close', () => { side.closed(); const k = (perIp.get(ip) ?? 1) - 1; if (k > 0) perIp.set(ip, k); else perIp.delete(ip); });
    });
  });
  await new Promise<void>((ok, no) => { http.once('error', no); http.listen(o.port, o.host ?? '0.0.0.0', ok); });
  const port = (http.address() as { port: number }).port;
  return {
    hub, db, port,
    /** Saves every room, then disconnects everybody. Their apps reconnect to the restarted server by themselves. */
    async stop() { clearInterval(timer); await saving; await hub.freeze(); dirty = true; await flush(); for (const c of wss.clients) c.terminate(); await new Promise((r) => { http.close(r); http.closeAllConnections(); }); await store.close(); await db.end(); },
  };
}
