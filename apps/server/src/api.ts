import type { IncomingMessage, ServerResponse } from 'node:http';
import { findChallenge, canEnter } from '@yek/engine';
import { clean, type Hub, type TeamRef } from '@yek/net';
import { ApiError, createGuest, deny, endSession, login, newId, publicUser, register, updateMe, userByToken, type UserRow } from './accounts.ts';
import { inTx, type Db } from './db.ts';
import type { Store } from './limits.ts';

export interface Ctx { db: Db; hub: Hub; store: Store; ip: string }
interface Call extends Ctx { req: IncomingMessage; p: Record<string, string>; q: URLSearchParams; body: Record<string, unknown>; token: string; user: UserRow | null }
type Handler = (c: Call & { me: UserRow }) => Promise<unknown>;
interface Route { method: string; re: RegExp; keys: string[]; auth: boolean; limit?: [string, number, number]; run: Handler }
const routes: Route[] = [];
const on = (spec: string, run: Handler, o: { auth?: boolean; limit?: [string, number, number] } = {}) => {
  const [method, path] = spec.split(' ') as [string, string], keys: string[] = [];
  routes.push({ method, keys, auth: o.auth ?? true, run, re: new RegExp(`^${path.replace(/:(\w+)/g, (_, k: string) => { keys.push(k); return '([\\w-]{1,64})'; })}$`), ...(o.limit ? { limit: o.limit } : {}) });
};
const text = (v: unknown, max: number) => clean(typeof v === 'string' ? v : '', max);
const signIn = async (c: Call, s: { id: string; token: string }) => ({ token: s.token, me: await me(c, s.id) });
const me = async (c: Ctx, id: string) => { const u = (await c.db.query<UserRow>('SELECT * FROM users WHERE id = $1', [id])).rows[0] ?? deny(404, 'NOT_FOUND', 'No such player'); return publicUser(u, c.hub.activity(id)); };
const nudge = (c: Ctx, ...ids: string[]) => ids.forEach((id) => c.hub.push(id, { t: 'social' }));

// ---- accounts --------------------------------------------------------------------
on('POST /api/auth/guest', async (c) => signIn(c, await createGuest(c.db, c.body.name, c.body.avatar)), { auth: false, limit: ['guest', 20, 3600] });
on('POST /api/auth/register', async (c) => signIn(c, await register(c.db, c.user, c.body)), { auth: false, limit: ['register', 10, 3600] });
on('POST /api/auth/login', async (c) => {
  // Also limited per name, so spreading guesses over many addresses does not help.
  if (!(await c.store.allow(`login:${String(c.body.username).toLowerCase().slice(0, 40)}`, 10, 900))) deny(429, 'SLOW_DOWN', 'Too many attempts. Try again in a few minutes.');
  return signIn(c, await login(c.db, c.body));
}, { auth: false, limit: ['login', 20, 900] });
on('POST /api/auth/logout', async (c) => { await endSession(c.db, c.token); c.hub.disconnect(c.me.id, 'You signed out'); });
on('GET /api/me', (c) => me(c, c.me.id));
on('PATCH /api/me', async (c) => { await updateMe(c.db, c.me, c.body); return me(c, c.me.id); }, { limit: ['me', 60, 600] });
on('DELETE /api/me', async (c) => { c.hub.disconnect(c.me.id, 'Your account was deleted'); await c.db.query('DELETE FROM users WHERE id = $1', [c.me.id]); });
on('GET /api/players', async (c) => {
  const s = text(c.q.get('search'), 16); if (s.length < 2) return [];
  return (await c.db.query<UserRow>(`SELECT * FROM users WHERE password_hash IS NOT NULL AND lower(username) LIKE $1 AND id <> $2 ORDER BY length(username), username LIMIT 10`, [`${s.toLowerCase().replace(/[%_\\]/g, '\\$&')}%`, c.me.id])).rows.map((u) => publicUser(u, c.hub.activity(u.id)));
}, { limit: ['search', 60, 60] });
on('GET /api/players/:id', (c) => me(c, c.p.id!));
on('POST /api/reports', async (c) => {
  const reason = ['chat', 'name', 'cheating', 'leaving'].find((r) => r === c.body.reason) ?? deny(400, 'BAD_REASON', 'Choose a reason');
  await c.db.query('INSERT INTO reports (reporter, target, reason, detail) SELECT $1, id, $3, $4 FROM users WHERE id = $2', [c.me.id, text(c.body.player, 64), reason, text(c.body.detail, 500)]);
}, { limit: ['report', 10, 3600] });

// ---- friends -----------------------------------------------------------------------
const pair = (x: string, y: string) => (x < y ? [x, y] : [y, x]) as [string, string];
on('GET /api/friends', async (c) => {
  const { rows } = await c.db.query<UserRow & { status: string; acted_by: string }>(`SELECT u.*, f.status, f.acted_by FROM friendships f JOIN users u ON u.id = CASE WHEN f.a = $1 THEN f.b ELSE f.a END WHERE $1 IN (f.a, f.b) ORDER BY lower(u.username)`, [c.me.id]);
  const list = (f: (r: (typeof rows)[number]) => boolean, seen = true) => rows.filter(f).map((r) => publicUser(r, seen ? c.hub.activity(r.id) : 'offline'));
  return { friends: list((r) => r.status === 'accepted'), incoming: list((r) => r.status === 'pending' && r.acted_by !== c.me.id, false), outgoing: list((r) => r.status === 'pending' && r.acted_by === c.me.id, false), blocked: list((r) => r.status === 'blocked' && r.acted_by === c.me.id, false) };
});
on('POST /api/friends', async (c) => {
  if (!c.me.password_hash) deny(403, 'GUEST', 'Create an account to add friends');
  const who = (await c.db.query<{ id: string }>('SELECT id FROM users WHERE password_hash IS NOT NULL AND (id = $1 OR lower(username) = lower($1))', [text(c.body.player, 64)])).rows[0] ?? deny(404, 'NOT_FOUND', 'No player with that name');
  if (who.id === c.me.id) deny(400, 'SELF', 'That is you');
  const [a, b] = pair(c.me.id, who.id), old = (await c.db.query<{ status: string; acted_by: string }>('SELECT * FROM friendships WHERE a = $1 AND b = $2', [a, b])).rows[0];
  // A block looks the same as a request that was never answered.
  if (!old) await c.db.query(`INSERT INTO friendships (a, b, status, acted_by) VALUES ($1, $2, 'pending', $3) ON CONFLICT DO NOTHING`, [a, b, c.me.id]);
  else if (old.status === 'pending' && old.acted_by !== c.me.id) await c.db.query(`UPDATE friendships SET status = 'accepted' WHERE a = $1 AND b = $2`, [a, b]);
  nudge(c, who.id);
}, { limit: ['friend', 40, 3600] });
on('POST /api/friends/:id/accept', async (c) => {
  const { rowCount } = await c.db.query(`UPDATE friendships SET status = 'accepted' WHERE a = $1 AND b = $2 AND status = 'pending' AND acted_by <> $3`, [...pair(c.me.id, c.p.id!), c.me.id]);
  if (!rowCount) deny(404, 'NOT_FOUND', 'That request is no longer there'); nudge(c, c.p.id!);
});
on('POST /api/friends/:id/block', async (c) => { await c.db.query(`INSERT INTO friendships (a, b, status, acted_by) VALUES ($1, $2, 'blocked', $3) ON CONFLICT (a, b) DO UPDATE SET status = 'blocked', acted_by = $3 WHERE friendships.status <> 'blocked'`, [...pair(c.me.id, c.p.id!), c.me.id]); nudge(c, c.p.id!); });
on('DELETE /api/friends/:id', async (c) => { await c.db.query(`DELETE FROM friendships WHERE a = $1 AND b = $2 AND (status <> 'blocked' OR acted_by = $3)`, [...pair(c.me.id, c.p.id!), c.me.id]); nudge(c, c.p.id!); });

// ---- teams ----------------------------------------------------------------------------
interface TeamRow { id: string; name: string; tag: string; emblem: string; captain_id: string; rating: number; rated_games: number; wins: number; losses: number; created_at: Date }
const teamView = async (c: Ctx, id: string) => {
  const t = (await c.db.query<TeamRow>('SELECT * FROM teams WHERE id = $1', [id])).rows[0] ?? deny(404, 'NOT_FOUND', 'No such team');
  const people = (await c.db.query<UserRow & { status: string }>('SELECT u.*, m.status FROM team_members m JOIN users u ON u.id = m.user_id WHERE m.team_id = $1 ORDER BY m.joined_at', [id])).rows;
  const matches = (await c.db.query('SELECT match_id AS id, won, score, rating_delta AS delta, opponent, ended_at AS at FROM team_matches WHERE team_id = $1 ORDER BY ended_at DESC LIMIT 20', [id])).rows;
  const better = t.rated_games ? (await c.db.query<{ n: number }>('SELECT count(*)::int + 1 AS n FROM teams WHERE rated_games > 0 AND rating > $1', [t.rating])).rows[0]!.n : null;
  const view = (r: UserRow) => publicUser(r, c.hub.activity(r.id)), streak = matches.findIndex((m) => !m.won);
  // Team honours follow from the record, so they can never drift from it.
  const honours = [['First win together', t.wins >= 1], ['Ten wins', t.wins >= 10], ['Three in a row', (streak < 0 ? matches.length : streak) >= 3], ['Rated 1400', t.rating >= 1400], ['Full squad of four', people.filter((p) => p.status === 'member').length >= 4]].filter(([, ok]) => ok).map(([n]) => n);
  return { id: t.id, name: t.name, tag: t.tag, emblem: t.emblem, captain: t.captain_id, rating: t.rating, played: t.rated_games, wins: t.wins, losses: t.losses, rank: better, since: t.created_at, honours, members: people.filter((p) => p.status === 'member').map(view), invited: people.filter((p) => p.status === 'invited').map(view), matches };
};
const captain = async (c: Call & { me: UserRow }) => { const t = (await c.db.query<TeamRow>('SELECT * FROM teams WHERE id = $1', [c.p.id])).rows[0] ?? deny(404, 'NOT_FOUND', 'No such team'); if (t.captain_id !== c.me.id) deny(403, 'NOT_CAPTAIN', 'Only the captain can do that'); return t; };
const teamFields = (b: Record<string, unknown>) => {
  const name = text(b.name, 24), tag = text(b.tag, 4).toUpperCase(), emblem = typeof b.emblem === 'string' && /^[a-z]{3,10}-(red|blue|green|yellow)$/.test(b.emblem) ? b.emblem : 'shield-red';
  if (name.length < 3) deny(400, 'BAD_NAME', 'Team names need at least 3 characters'); if (!/^[A-Z0-9]{2,4}$/.test(tag)) deny(400, 'BAD_TAG', 'Tags are 2 to 4 letters or digits');
  return { name, tag, emblem };
};
const unique = async <T>(p: Promise<T>) => p.catch((e: { code?: string }) => { if (e.code === '23505') deny(409, 'NAME_TAKEN', 'That team name is taken'); throw e; });
on('GET /api/teams', async (c) => {
  const rows = (await c.db.query<{ team_id: string; status: string }>('SELECT team_id, status FROM team_members WHERE user_id = $1 ORDER BY joined_at', [c.me.id])).rows;
  const of = (s: string) => Promise.all(rows.filter((r) => r.status === s).map((r) => teamView(c, r.team_id))); return { teams: await of('member'), invites: await of('invited') };
});
on('POST /api/teams', async (c) => {
  if (!c.me.password_hash) deny(403, 'GUEST', 'Create an account to start a team');
  const f = teamFields(c.body), id = newId('team');
  if ((await c.db.query<{ n: number }>('SELECT count(*)::int AS n FROM teams WHERE captain_id = $1', [c.me.id])).rows[0]!.n >= 3) deny(400, 'TOO_MANY', 'You already captain three teams');
  await unique(inTx(c.db, async (tx) => { await tx.query('INSERT INTO teams (id, name, tag, emblem, captain_id) VALUES ($1,$2,$3,$4,$5)', [id, f.name, f.tag, f.emblem, c.me.id]); await tx.query(`INSERT INTO team_members (team_id, user_id, status) VALUES ($1, $2, 'member')`, [id, c.me.id]); }));
  return teamView(c, id);
}, { limit: ['team', 10, 3600] });
on('GET /api/teams/:id', (c) => teamView(c, c.p.id!));
on('PATCH /api/teams/:id', async (c) => { const t = await captain(c), f = teamFields({ name: t.name, tag: t.tag, emblem: t.emblem, ...c.body }); await unique(c.db.query('UPDATE teams SET name = $2, tag = $3, emblem = $4 WHERE id = $1', [t.id, f.name, f.tag, f.emblem])); return teamView(c, t.id); });
on('DELETE /api/teams/:id', async (c) => { const t = await captain(c); await c.db.query('DELETE FROM teams WHERE id = $1', [t.id]); });
on('POST /api/teams/:id/invite', async (c) => {
  const t = await captain(c), who = (await c.db.query<{ id: string }>('SELECT id FROM users WHERE password_hash IS NOT NULL AND (id = $1 OR lower(username) = lower($1))', [text(c.body.player, 64)])).rows[0] ?? deny(404, 'NOT_FOUND', 'No player with that name');
  if ((await c.db.query<{ n: number }>('SELECT count(*)::int AS n FROM team_members WHERE team_id = $1', [t.id])).rows[0]!.n >= 12) deny(400, 'FULL', 'A team can have up to 12 people');
  await c.db.query(`INSERT INTO team_members (team_id, user_id, status) VALUES ($1, $2, 'invited') ON CONFLICT DO NOTHING`, [t.id, who.id]); nudge(c, who.id); return teamView(c, t.id);
}, { limit: ['tinvite', 40, 3600] });
on('POST /api/teams/:id/accept', async (c) => { const { rowCount } = await c.db.query(`UPDATE team_members SET status = 'member', joined_at = now() WHERE team_id = $1 AND user_id = $2 AND status = 'invited'`, [c.p.id, c.me.id]); if (!rowCount) deny(404, 'NOT_FOUND', 'That invitation is no longer there'); return teamView(c, c.p.id!); });
on('POST /api/teams/:id/captain', async (c) => { const t = await captain(c), { rowCount } = await c.db.query(`UPDATE teams SET captain_id = $2 WHERE id = $1 AND EXISTS (SELECT 1 FROM team_members WHERE team_id = $1 AND user_id = $2 AND status = 'member')`, [t.id, text(c.body.player, 64)]); if (!rowCount) deny(400, 'NOT_MEMBER', 'Choose a member of the team'); return teamView(c, t.id); });
on('DELETE /api/teams/:id/members/:user', async (c) => {
  if (c.p.user !== c.me.id) await captain(c);
  const t = (await c.db.query<TeamRow>('SELECT * FROM teams WHERE id = $1', [c.p.id])).rows[0]; if (t?.captain_id === c.p.user) deny(400, 'CAPTAIN', 'Hand over the captaincy or disband the team first');
  await c.db.query('DELETE FROM team_members WHERE team_id = $1 AND user_id = $2', [c.p.id, c.p.user]); nudge(c, c.p.user!);
});

// ---- rankings, history, challenges ---------------------------------------------------------
/** The first rows of a ranking. `me` and `country` narrow the players' list; the public top ten of the website passes neither. */
async function top(db: Db, kind: string, scope: string, period: string, me: string, country: string | null, limit = 100) {
  const since = period === 'week' ? `date_trunc('week', now())` : period === 'month' ? `date_trunc('month', now())` : null;
  const args: unknown[] = [];
  if (kind === 'teams') {
    const q = since
      ? `SELECT t.id, t.name, t.tag, t.emblem, t.rating, sum(m.rating_delta)::int AS value, count(*)::int AS played, count(*) FILTER (WHERE m.won)::int AS wins FROM team_matches m JOIN teams t ON t.id = m.team_id WHERE m.ended_at >= ${since} GROUP BY t.id ORDER BY value DESC, wins DESC LIMIT ${limit}`
      : `SELECT id, name, tag, emblem, rating, rating AS value, rated_games AS played, wins FROM teams WHERE rated_games > 0 ORDER BY rating DESC, wins DESC LIMIT ${limit}`;
    return (await db.query(q)).rows;
  }
  let where = 'u.password_hash IS NOT NULL';
  if (scope === 'friends') { args.push(me); where += ` AND (u.id = $1 OR EXISTS (SELECT 1 FROM friendships f WHERE f.status = 'accepted' AND ((f.a = $1 AND f.b = u.id) OR (f.b = $1 AND f.a = u.id))))`; }
  if (scope === 'region') { if (!country) deny(400, 'NO_COUNTRY', 'Set your country in your profile to see your region'); args.push(country); where += ` AND u.country = $1`; }
  const cols = 'u.id, u.username AS name, u.avatar, u.frame, u.country, u.rating';
  const q = kind === 'tournaments'
    ? `SELECT ${cols}, sum(p.points)::int AS value, count(*)::int AS played, count(*) FILTER (WHERE p.place = 1)::int AS wins FROM tournament_players p JOIN users u ON u.id = p.user_id WHERE ${where} AND p.points > 0 ${since ? `AND p.ended_at >= ${since}` : ''} GROUP BY u.id ORDER BY value DESC, wins DESC LIMIT ${limit}`
    : since
      ? `SELECT ${cols}, sum(p.rating_delta)::int AS value, count(*)::int AS played, count(*) FILTER (WHERE p.won)::int AS wins FROM match_players p JOIN users u ON u.id = p.user_id WHERE ${where} AND p.rating_delta IS NOT NULL AND p.ended_at >= ${since} GROUP BY u.id ORDER BY value DESC, wins DESC LIMIT ${limit}`
      : `SELECT ${cols}, u.rating AS value, u.rated_games AS played, (SELECT count(*)::int FROM match_players p WHERE p.user_id = u.id AND p.won AND p.rating_delta IS NOT NULL) AS wins FROM users u WHERE ${where} AND u.rated_games > 0 ORDER BY u.rating DESC, u.rated_games DESC LIMIT ${limit}`;
  return (await db.query(q, args)).rows;
}
on('GET /api/leaderboard', (c) => top(c.db, c.q.get('kind') ?? 'players', c.q.get('scope') ?? 'global', c.q.get('period') ?? 'all', c.me.id, c.me.country));

// ---- for anybody: the official website, and anything else that wants to show how the arena is doing ------
interface Public { status: { at: number; value?: unknown }; board: { at: number; kind: string; value: unknown } }
const pubs = new WeakMap<Ctx, Public>(), FRESH = 15_000;
const pub = (c: Ctx) => { let p = pubs.get(c); if (!p) pubs.set(c, (p = { status: { at: 0 }, board: { at: 0, kind: '', value: null } })); return p; };
const anyone = async (c: Ctx) => { if (!(await c.store.allow(`public:${c.ip}`, 60, 60))) deny(429, 'SLOW_DOWN', 'Too many requests'); return pub(c); };
on('GET /api/status', async (c) => {
  const p = (await anyone(c)).status;
  if (p.value === undefined || Date.now() - p.at > FRESH) {
    const [r] = (await c.db.query<{ matches: number; players: number }>('SELECT (SELECT count(*)::int FROM matches) AS matches, (SELECT count(*)::int FROM users WHERE password_hash IS NOT NULL) AS players')).rows;
    const playing = [...c.hub.rooms.values()].filter((x) => x.phase === 'match');
    p.value = { online: [...c.hub.sessions.values()].filter((s) => s.wire).length, rooms: c.hub.rooms.size, playing: playing.length, live: playing.filter((x) => x.seats.some((s) => !s.bot && !s.left)).length, matches: r?.matches ?? 0, players: r?.players ?? 0 }; p.at = Date.now();
  }
  return p.value;
}, { auth: false });
on('GET /api/leaderboard/top', async (c) => {
  const kind = c.q.get('kind') ?? 'players', p = (await anyone(c)).board; if (kind !== 'players' && kind !== 'teams' && kind !== 'tournaments') deny(400, 'BAD_KIND', 'Choose players, teams or tournaments');
  if (p.kind !== kind || Date.now() - p.at > FRESH) { p.value = await top(c.db, kind, 'global', 'all', '', null, 10); p.kind = kind; p.at = Date.now(); }
  return p.value;
}, { auth: false });
on('GET /api/history', async (c) => (await c.db.query(`SELECT m.id, m.kind, m.format, m.ranked, m.team_size AS "teamSize", m.rounds, m.duration_ms AS "durationMs", m.seats, m.ended_at AS at, p.place, p.won, p.forfeited, p.score, p.xp, p.rating_delta AS delta, p.stats
  FROM match_players p JOIN matches m ON m.id = p.match_id WHERE p.user_id = $1 AND p.ended_at < COALESCE($2::timestamptz, 'infinity') ORDER BY p.ended_at DESC LIMIT 30`, [c.me.id, c.q.get('before') && !Number.isNaN(Date.parse(c.q.get('before')!)) ? c.q.get('before') : null])).rows);
on('GET /api/challenges', async (c) => (await c.db.query('SELECT challenge_id AS id, progress, attempts, completed_at AS "completedAt", updated_at AS "updatedAt" FROM challenge_progress WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 200', [c.me.id])).rows);
on('GET /api/tournaments', async (c) => (await c.db.query(`SELECT t.id, t.name, t.format, t.team_size AS "teamSize", t.winner, t.runner_up AS "runnerUp", t.ended_at AS at, p.place FROM tournaments t LEFT JOIN tournament_players p ON p.tournament_id = t.id AND p.user_id = $1
  WHERE t.status = 'done' AND (t.visibility = 'public' OR p.user_id IS NOT NULL OR t.host_id = $1) ORDER BY t.ended_at DESC LIMIT 50`, [c.me.id])).rows);
on('GET /api/tournaments/:id', async (c) => (await c.db.query<{ state: unknown }>(`SELECT state FROM tournaments WHERE id = $1`, [c.p.id])).rows[0]?.state ?? deny(404, 'NOT_FOUND', 'No such tournament'));

// ---- plumbing --------------------------------------------------------------------------------
async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0; const parts: Buffer[] = [];
  for await (const b of req) { size += (b as Buffer).length; if (size > 16_384) deny(413, 'TOO_LARGE', 'Request is too large'); parts.push(b as Buffer); }
  if (!size) return {};
  try { const v: unknown = JSON.parse(Buffer.concat(parts).toString()); if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>; } catch { /* reported below */ }
  return deny(400, 'BAD_JSON', 'The request body must be a JSON object');
}
export async function handleApi(ctx: Ctx, req: IncomingMessage, res: ServerResponse, url: URL) {
  // Tokens travel in a header and never in cookies, so other sites cannot act for a signed-in player.
  res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type'); res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE'); res.setHeader('Access-Control-Max-Age', '86400'); res.setHeader('Cache-Control', 'no-store');
  const send = (status: number, v: unknown) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(v ?? { ok: true })); };
  if (req.method === 'OPTIONS') { res.statusCode = 204; res.end(); return; }
  try {
    if (url.pathname === '/api/health') { await ctx.db.query('SELECT 1'); return send(200, { ok: true, store: await ctx.store.ready(), rooms: ctx.hub.rooms.size, online: [...ctx.hub.sessions.values()].filter((s) => s.wire).length }); }
    if (!(await ctx.store.allow(`ip:${ctx.ip}`, 600, 60))) deny(429, 'SLOW_DOWN', 'Too many requests');
    for (const r of routes) {
      const m = r.method === req.method ? r.re.exec(url.pathname) : null; if (!m) continue;
      const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '', user = token ? await userByToken(ctx.db, token) : null;
      if (r.auth && !user) deny(401, 'AUTH', 'Sign in first');
      if (r.limit && !(await ctx.store.allow(`${r.limit[0]}:${user && r.auth ? user.id : ctx.ip}`, r.limit[1], r.limit[2]))) deny(429, 'SLOW_DOWN', 'Too many attempts. Try again later.');
      const body = req.method === 'GET' ? {} : await readBody(req);
      return send(200, await r.run({ ...ctx, req, p: Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]!])), q: url.searchParams, body, token, user, me: user! }));
    }
    deny(404, 'NOT_FOUND', 'No such address');
  } catch (e) {
    if (e instanceof ApiError) return send(e.status, { error: e.code, message: e.message });
    console.error(req.method, url.pathname, e); send(500, { error: 'ERROR', message: 'Something went wrong' });
  }
}
export const routeList = () => routes.map((r) => `${r.method} ${r.re.source.slice(1, -1).replaceAll('\\/', '/').replaceAll('([\\w-]{1,64})', ':id')}`);

export async function teamRef(db: Db, pid: string, id: string): Promise<TeamRef | null> { return (await db.query<TeamRef>(`SELECT t.id, t.name, t.tag, t.emblem FROM teams t JOIN team_members m ON m.team_id = t.id WHERE t.id = $2 AND m.user_id = $1 AND m.status = 'member'`, [pid, id])).rows[0] ?? null; }
export async function areFriends(db: Db, x: string, y: string) { return !!(await db.query(`SELECT 1 FROM friendships WHERE a = $1 AND b = $2 AND status = 'accepted'`, pair(x, y))).rowCount; }
export async function friendIds(db: Db, id: string) { return (await db.query<{ id: string }>(`SELECT CASE WHEN a = $1 THEN b ELSE a END AS id FROM friendships WHERE $1 IN (a, b) AND status = 'accepted'`, [id])).rows.map((r) => r.id); }
export async function mayEnterChallenge(db: Db, pid: string, id: string) { const u = (await db.query<UserRow>('SELECT * FROM users WHERE id = $1', [pid])).rows[0], ch = findChallenge(id, Date.now()); return !!u && !!ch && canEnter(ch, u.career); }
