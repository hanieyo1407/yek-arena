import { advanceChallenge, applyResult, findChallenge, grantAchievements, newProgress, rateMatch, type ChallengeProgress, type MatchResult } from '@yek/engine';
import type { Reward, Room, TourneyView } from '@yek/net';
import type { UserRow } from './accounts.ts';
import { inTx, type Db, type Tx } from './db.ts';

/** After this many rated meetings in 24 hours the same opponents stop earning rating from each other. */
export const PAIR_LIMIT = 5;

export async function recordMatch(db: Db, room: Room, result: MatchResult, forfeits: Set<string>, now = Date.now()): Promise<Record<string, Reward>> {
  const seats = room.snapshot().seats, humans = seats.filter((s) => !s.bot).map((s) => s.pid);
  return inTx(db, async (tx) => {
    // After a crash a room resumes from its last snapshot and may finish the same match again. It only counts once.
    if ((await tx.query('SELECT 1 FROM matches WHERE id = $1', [result.matchId])).rowCount) return {};
    // Always locked in the same order, so two matches finishing together cannot deadlock.
    const users = new Map((await tx.query<UserRow>('SELECT * FROM users WHERE id = ANY($1) ORDER BY id FOR UPDATE', [humans])).rows.map((u) => [u.id, u]));
    // Someone who deleted their account mid-match has no row, and then the match is not rated.
    const deltas = room.ranked && humans.length === seats.length && users.size === humans.length ? await rate(tx, users, result, forfeits) : null, out: Record<string, Reward> = {};
    await tx.query('INSERT INTO matches (id, kind, format, ranked, team_size, rounds, duration_ms, seats, tournament_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [result.matchId, room.kind, result.format, !!deltas, result.teamSize, result.rounds, result.durationMs,
      JSON.stringify(seats.map((s) => { const p = result.players.find((x) => x.pid === s.pid)!; return { pid: s.bot ? null : s.pid, name: s.name, avatar: s.avatar, bot: s.bot, side: p.side, place: p.place, won: p.won }; })), room.tourney?.id ?? null]);
    for (const p of result.players) {
      const u = users.get(p.pid); if (!u) continue;
      const left = forfeits.has(p.pid), { xp, achievements } = applyResult(u.career, result, p.pid, humans.length, left), got = achievements.map((a) => a.id), delta = deltas?.[p.pid] ?? null;
      let challenge: Reward['challenge'] = null;
      const ch = room.challenge ? findChallenge(room.challenge, now) : undefined;
      if (ch && !left) {
        const row = (await tx.query<{ progress: number; attempts: number; completed_at: Date | null }>('SELECT * FROM challenge_progress WHERE user_id = $1 AND challenge_id = $2 FOR UPDATE', [u.id, ch.id])).rows[0];
        const prev: ChallengeProgress = row ? { id: ch.id, progress: row.progress, attempts: row.attempts, completedAt: row.completed_at?.getTime() ?? null } : newProgress(ch.id);
        const { progress, completed } = advanceChallenge(ch, prev, result, p.pid, now);
        await tx.query(`INSERT INTO challenge_progress (user_id, challenge_id, progress, attempts, completed_at) VALUES ($1,$2,$3,$4,$5)
          ON CONFLICT (user_id, challenge_id) DO UPDATE SET progress = $3, attempts = $4, completed_at = $5, updated_at = now()`, [u.id, ch.id, progress.progress, progress.attempts, progress.completedAt ? new Date(progress.completedAt) : null]);
        if (completed) { u.career.xp += ch.reward.xp; u.career.challenges++; got.push(...grantAchievements(u.career).map((a) => a.id)); }
        challenge = { id: ch.id, progress: progress.progress, goal: ch.goal.count, completed };
      }
      const rating = u.rating + (delta ?? 0);
      await tx.query('UPDATE users SET career = $2, rating = $3, peak_rating = GREATEST(peak_rating, $3), rated_games = rated_games + $4, last_seen = now() WHERE id = $1', [u.id, u.career, rating, delta === null ? 0 : 1]);
      await tx.query('INSERT INTO match_players (match_id, user_id, side, place, won, forfeited, score, xp, rating_delta, stats) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [result.matchId, u.id, p.side, left ? result.sides : p.place, p.won && !left, left, p.score, xp, delta, p.stats]);
      out[u.id] = { xp: xp + (challenge?.completed ? ch!.reward.xp : 0), ratingDelta: delta, rating: delta === null ? null : rating, achievements: got, challenge, career: u.career };
    }
    await rateTeams(tx, room, result, forfeits, users);
    return out;
  });
}

/** Rating changes per player, or null when fair-play limits switch rating off for this match. */
async function rate(tx: Tx, users: Map<string, UserRow>, r: MatchResult, forfeits: Set<string>): Promise<Record<string, number> | null> {
  const ids = [...users.keys()];
  const { rows } = await tx.query<{ n: number }>(`SELECT count(*)::int AS n FROM match_players x JOIN match_players y ON x.match_id = y.match_id AND x.user_id < y.user_id
    WHERE x.user_id = ANY($1) AND y.user_id = ANY($1) AND x.side <> y.side AND x.rating_delta IS NOT NULL AND x.ended_at > now() - interval '24 hours' GROUP BY x.user_id, y.user_id ORDER BY n DESC LIMIT 1`, [ids]);
  if ((rows[0]?.n ?? 0) >= PAIR_LIMIT) return null;
  // Each side is rated as its average; a player who walked out is ranked behind everybody.
  const sides = [...new Set(r.players.map((p) => p.side))].map((side) => {
    const list = r.players.filter((p) => p.side === side), us = list.map((p) => users.get(p.pid)!), avg = (f: (u: UserRow) => number) => us.reduce((a, u) => a + f(u), 0) / us.length;
    return { id: String(side), rating: avg((u) => u.rating), games: Math.round(avg((u) => u.rated_games)), place: r.teamSize === 1 && forfeits.has(list[0]!.pid) ? r.sides + 1 : list[0]!.place };
  });
  const d = rateMatch(sides);
  return Object.fromEntries(r.players.map((p) => [p.pid, r.teamSize > 1 && forfeits.has(p.pid) ? Math.min(d[p.side]!, -12) : d[p.side]!]));
}

/** Counts a team match when both sides were registered teams fielding only their own members. */
async function rateTeams(tx: Tx, room: Room, r: MatchResult, forfeits: Set<string>, users: Map<string, UserRow>) {
  const refs = room.teams; if (r.sides !== 2 || r.teamSize < 2 || !refs[0]?.id || !refs[1]?.id || refs[0].id === refs[1].id || forfeits.size) return;
  const ids = refs.map((t) => t!.id), { rows: teams } = await tx.query<{ id: string; name: string; rating: number; rated_games: number }>('SELECT id, name, rating, rated_games FROM teams WHERE id = ANY($1) ORDER BY id FOR UPDATE', [ids]);
  const { rows: members } = await tx.query<{ team_id: string; user_id: string }>(`SELECT team_id, user_id FROM team_members WHERE team_id = ANY($1) AND status = 'member'`, [ids]);
  if (teams.length !== 2 || !r.players.every((p) => users.has(p.pid) && members.some((m) => m.user_id === p.pid && m.team_id === ids[p.side]))) return;
  const { rows } = await tx.query<{ n: number }>(`SELECT count(*)::int AS n FROM team_matches a JOIN team_matches b ON a.match_id = b.match_id WHERE a.team_id = $1 AND b.team_id = $2 AND a.ended_at > now() - interval '24 hours'`, ids);
  const by = (side: number) => teams.find((t) => t.id === ids[side])!, first = (side: number) => r.players.find((p) => p.side === side)!;
  const d = rows[0]!.n >= PAIR_LIMIT ? { 0: 0, 1: 0 } : rateMatch([0, 1].map((s) => ({ id: String(s), rating: by(s).rating, games: by(s).rated_games, place: first(s).place })));
  for (const s of [0, 1] as const) {
    const won = first(s).won, delta = (d as Record<string, number>)[s]!;
    await tx.query('UPDATE teams SET rating = rating + $2, rated_games = rated_games + 1, wins = wins + $3, losses = losses + $4 WHERE id = $1', [ids[s], delta, won ? 1 : 0, won ? 0 : 1]);
    await tx.query('INSERT INTO team_matches (match_id, team_id, won, score, rating_delta, opponent) VALUES ($1,$2,$3,$4,$5,$6)', [r.matchId, ids[s], won, first(s).score, delta, by(1 - s).name]);
  }
}

export async function saveTourney(db: Db, t: TourneyView) {
  const name = (i: number) => (t.bracket?.done ? t.entrants.find((e) => e.id === t.bracket!.ranking[i])?.name ?? null : null);
  await db.query(`INSERT INTO tournaments (id, name, format, visibility, status, team_size, host_id, winner, runner_up, state, ended_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
    ON CONFLICT (id) DO UPDATE SET status = $5, winner = $8, runner_up = $9, state = $10, ended_at = $11`, [t.id, t.name, t.format, t.visibility, t.status, t.teamSize, t.hostPid, name(0), name(1), JSON.stringify(t), t.endedAt ? new Date(t.endedAt) : null]);
}
const POINTS = [100, 60, 35, 35];
export async function recordTourney(db: Db, t: TourneyView) {
  const people = t.entrants.filter((e) => !e.bot);
  await inTx(db, async (tx) => {
    for (const e of people) {
      const place = t.bracket!.ranking.indexOf(e.id) + 1;
      // Ranking points need a real public field, so nobody can farm them against computers or a friend.
      const points = t.visibility === 'public' && people.length >= 3 ? POINTS[place - 1] ?? 10 : 0;
      for (const u of (await tx.query<UserRow>('SELECT * FROM users WHERE id = ANY($1) ORDER BY id FOR UPDATE', [e.members])).rows) {
        u.career.tournaments++; if (people.length >= 2) { u.career.xp += place === 1 ? 120 : place === 2 ? 60 : 20; if (place === 1) u.career.tournamentWins++; }
        grantAchievements(u.career); await tx.query('UPDATE users SET career = $2 WHERE id = $1', [u.id, u.career]);
        await tx.query('INSERT INTO tournament_players (tournament_id, user_id, place, points) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [t.id, u.id, place, points]);
      }
    }
  });
}
