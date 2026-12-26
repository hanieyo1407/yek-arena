# Database

PostgreSQL 14 or newer. The schema is in `apps/server/migrations/`. The server applies new files in order at every start, each in its own transaction and all behind a lock, so starting two servers at once is safe. To change the schema add `002_name.sql`; never edit a file that has been applied somewhere.

| Table | What it holds |
|---|---|
| `users` | Players and guests (no password). Rating, progress (`career`), appearance. |
| `sessions` | Sign-ins, 60 days. Only the SHA-256 of each token. |
| `friendships` | One row per pair: asked, accepted or blocked, and by whom. |
| `teams`, `team_members` | Teams, their captain, members and open invitations. |
| `matches`, `match_players` | Every finished online match and each person's part in it. Weekly and monthly rankings are sums over `match_players`. |
| `team_matches` | Rated matches between registered teams. |
| `tournaments`, `tournament_players` | Tournaments with their bracket and state; places and points once they end. |
| `challenge_progress` | Progress and completion per challenge. |
| `reports` | Reports about players, for the operator. |
| `hub_state` | Running games, when there is no Redis. |
| `migrations` | Which migration files have been applied. |

Deleting an account removes its sessions, friendships, results, progress and the teams it captains through `ON DELETE CASCADE`. The names in `matches.seats` stay, because they belong to the other players' history.

There is no screen for operators yet. To read reports:

```sql
SELECT r.created_at, a.username AS reporter, b.username AS target, r.reason, r.detail
FROM reports r JOIN users a ON a.id = r.reporter JOIN users b ON b.id = r.target ORDER BY r.created_at DESC;
```

Back up with `pg_dump`. Nothing outside PostgreSQL needs saving; Redis holds only counters and running games.
