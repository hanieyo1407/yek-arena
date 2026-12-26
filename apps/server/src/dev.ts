/** Development server: brings its own PostgreSQL, so nothing needs installing. Not for production. */
import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { startServer } from './server.ts';

const dir = resolve(process.env.DATA_DIR ?? '.data/postgres'), dbPort = Number(process.env.DB_PORT ?? 54329), fresh = !existsSync(dir);
// Data folders from before the project became YEK! Arena hold a database called `uno`. They keep it, so nothing in them is lost.
const mark = join(dir, 'yek-arena'), db = fresh || existsSync(mark) ? 'yek' : 'uno';
const pg = new EmbeddedPostgres({ databaseDir: dir, user: db, password: db, port: dbPort, persistent: true, onLog: () => {}, onError: (e) => { if (e) console.error(String(e)); } });
if (fresh) { await pg.initialise(); writeFileSync(mark, ''); }
await pg.start(); if (fresh) await pg.createDatabase(db);
const web = resolve(process.env.STATIC_DIR ?? import.meta.dirname + '/../../client/dist'), site = process.env.SITE_DIR === '' ? '' : resolve(process.env.SITE_DIR ?? import.meta.dirname + '/../../site/dist');
// The website needs the game below it. Without a game folder there is no website, only the game at the top.
const s = await startServer({ databaseUrl: `postgres://${db}:${db}@127.0.0.1:${dbPort}/${db}`, port: Number(process.env.PORT ?? 8080), staticDir: web, ...(site && existsSync(join(site, 'index.html')) ? { siteDir: site } : {}), trustProxy: process.env.TRUST_PROXY === '1', ...(process.env.PUBLIC_URL ? { publicUrl: process.env.PUBLIC_URL } : {}) });
console.log(`YEK! Arena development server: http://localhost:${s.port}`);
let ending = false;
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { if (ending) return; ending = true; void s.stop().then(() => pg.stop()).then(() => process.exit(0)); });
