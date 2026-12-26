# REST API

Accounts, friends, teams, rankings and history. Games themselves run over the WebSocket described in [PROTOCOL.md](PROTOCOL.md). Offline and local network play use none of this.

- Address: `/api` on the server. Bodies and answers are JSON; a body may be 16 KB.
- Sign-in: send `Authorization: Bearer <token>` with the token from one of the three sign-in calls. It is valid for 60 days. There are no cookies.
- Errors: `{ "error": "CODE", "message": "A sentence for the player" }` with status 400 (invalid), 401 `AUTH`, 403, 404 `NOT_FOUND`, 409 (taken), 413 `TOO_LARGE`, 429 `SLOW_DOWN` or 500 `ERROR`.
- Limits: 600 requests a minute per address, and the lower ones noted below. Calls that need no sign-in are counted per address, the others per player.
- Calls without anything to return answer `{ "ok": true }`.

A **player** looks like this everywhere:

```json
{ "id": "...", "name": "Thoko", "guest": false, "avatar": "fox", "frame": "plain", "country": "MW", "rating": 1240, "peakRating": 1262,
  "ratedGames": 31, "tier": "Silver", "level": 7, "career": { "xp": 4100 }, "activity": "offline", "since": "2026-01-02T10:00:00.000Z" }
```

`tier` is `null` before the first rated match. `activity` is `offline`, `online` or `playing` (in a room). `career` holds the full progress record; the type `Career` in `packages/engine/src/progression.ts` lists its fields.

## Accounts

| Call | Body | Notes |
|---|---|---|
| `POST /api/auth/guest` | `name?`, `avatar?` | Returns `{ token, me }`. 20 an hour. |
| `POST /api/auth/register` | `username`, `password`, `country?`, `avatar?` | Name of 3 to 16 letters, digits or `_`; password of 8 or more characters. Sent with a guest's token it turns that guest into an account and keeps the progress. 10 an hour. |
| `POST /api/auth/login` | `username`, `password` | 20 per address and 10 per name in 15 minutes. |
| `POST /api/auth/logout` | | Ends this session. |
| `GET /api/me` | | Your own player. |
| `PATCH /api/me` | any of `avatar`, `frame`, `country` (two letters) | Locked cosmetics are refused. |
| `DELETE /api/me` | | Deletes the account for good. |
| `GET /api/players?search=` | | Up to 10 accounts whose name starts with the text (2 characters or more). |
| `GET /api/players/:id` | | |
| `POST /api/reports` | `player`, `reason` (`chat`, `name`, `cheating`, `leaving`), `detail?` | Stored for the operator. 10 an hour. |

## Friends

Guests cannot add friends. `player` is an id or a name.

| Call | Body | Notes |
|---|---|---|
| `GET /api/friends` | | `{ friends, incoming, outgoing, blocked }`, each a list of players. |
| `POST /api/friends` | `player` | Asks. Accepts at once if they already asked you. |
| `POST /api/friends/:id/accept` | | |
| `POST /api/friends/:id/block` | | The other person cannot tell. |
| `DELETE /api/friends/:id` | | Removes, declines, withdraws or unblocks. |

## Teams

A **team** is `{ id, name, tag, emblem, captain, rating, played, wins, losses, rank, since, honours, members, invited, matches }`. `matches` are its last 20 rated matches.

| Call | Body | Notes |
|---|---|---|
| `GET /api/teams` | | `{ teams, invites }`: yours, and those that invited you. |
| `POST /api/teams` | `name`, `tag`, `emblem` | Up to three teams per captain. `emblem` is `<shape>-<colour>`. |
| `GET /api/teams/:id` | | |
| `PATCH /api/teams/:id` | any of `name`, `tag`, `emblem` | Captain only. |
| `DELETE /api/teams/:id` | | Captain only. |
| `POST /api/teams/:id/invite` | `player` | Captain only. Up to 12 people, invited ones included. |
| `POST /api/teams/:id/accept` | | |
| `POST /api/teams/:id/captain` | `player` | Hands the team over to a member. |
| `DELETE /api/teams/:id/members/:user` | | Yourself (leave or decline), or anybody if you are the captain. |

## Rankings, history, challenges, tournaments

| Call | Notes |
|---|---|
| `GET /api/leaderboard?kind=&scope=&period=` | `kind`: `players`, `teams`, `tournaments`. `scope`: `global`, `friends`, `region` (not for teams). `period`: `all`, `month`, `week`. Up to 100 rows with `id`, `name`, `value`, `played`, `wins`. For players and teams `value` is the rating (`all`) or the points gained in the period; for tournaments it is ranking points. Only people and teams with rated results appear. |
| `GET /api/history?before=` | Your last 30 finished online matches; pass the `at` of the oldest to continue. |
| `GET /api/challenges` | Your progress per challenge. |
| `GET /api/tournaments` | The last 50 finished tournaments that were public, that you hosted or that you played in. |
| `GET /api/tournaments/:id` | One tournament with its bracket. |

## Health

`GET /api/health` needs no sign-in and answers `{ "ok": true, "store": true, "rooms": 3, "online": 12 }`, or an error when the database cannot be reached. Use it for monitoring.

## For the website

These two need no sign-in and answer anybody. The official website (see [Website](WEBSITE.md)) reads them; so may anything else. Nothing here names a player who is not ranked.

| Call | Notes |
|---|---|
| `GET /api/status` | `{ online, rooms, playing, live, matches, players }`: how many connections and rooms there are right now (`playing` of the rooms are running a match, and in `live` of those a person is sitting at the table), and how many matches and accounts the server has recorded in all. Counted afresh, cached for 15 seconds, and limited to 60 calls a minute per address. |
| `GET /api/leaderboard/top?kind=` | The first ten of the ranking of `kind` (`players` as an account is rated, `teams`, `tournaments`), in the form of `GET /api/leaderboard?kind=&scope=global&period=all`. The same cache and limit. |
