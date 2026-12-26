# Running an online server

Offline and local network play never need this.

## With Docker

You need a machine with Docker, ports 80 and 443 open, and a domain name pointing to it.

```sh
printf 'POSTGRES_PASSWORD=%s\nDOMAIN=play.example.com\n' "$(openssl rand -hex 24)" > .env
docker compose up -d --build
curl https://play.example.com/api/health
```

This starts the server with the web client, the official website, PostgreSQL, Redis and Caddy, which obtains the certificate. To update, run `git pull` and the second command again: running matches are saved during shutdown and continue afterwards.

The container files have not been built yet, because the machine this project was made on has no Docker. The same server file they run is tested as its own process with PostgreSQL and Redis (`apps/server/test/production.test.ts`).

## Without Docker

Node 20.12 or newer, PostgreSQL 14 or newer, Redis 7 or newer if you want it.

```sh
npm ci
npm run build
cp .env.example .env      # set DATABASE_URL
npm start
```

`apps/server/dist/server.js` contains all its dependencies. It needs `apps/server/migrations` next to its folder and serves `apps/client/dist`. Keep it running with systemd or similar; it saves and stops on SIGTERM within a few seconds.

Put a proxy with a certificate in front. It must pass WebSocket upgrades for `/ws`, and set `X-Forwarded-For`. For nginx:

```nginx
location / {
  proxy_pass http://127.0.0.1:8080;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_read_timeout 120s;
}
```

## Updating from an older copy

Before version 1.0.0 the project had another name, and so had its database and its Docker project. The data does not have to move: tell the new version to keep using it.

- **Docker.** Docker finds the stored data by the project name, which was the name of the folder. Before the first `docker compose up` add three lines to `.env`, with the old folder's name in the first:

  ```sh
  COMPOSE_PROJECT_NAME=uno-arena
  POSTGRES_USER=uno
  POSTGRES_DB=uno
  ```

  Make a copy first: `docker compose exec db pg_dump -U uno uno > backup.sql`. Without these lines the server starts with an empty database next to the old one; adding them later brings the old one back.
- **Without Docker.** Keep `DATABASE_URL` as it is. The tables have not changed.
- **Development.** `npm run dev:server` recognises an old data folder and keeps its database.

Players stay signed in as long as the address of the server stays the same.

## Settings

| Variable | |
|---|---|
| `DATABASE_URL` | Required. |
| `REDIS_URL` | Optional. Without it, limits are counted in the process and running games are saved to PostgreSQL. |
| `PORT` | 8080. |
| `TRUST_PROXY` | `1` behind exactly one proxy, otherwise `0`. The server then believes the last address in `X-Forwarded-For`. With the wrong value, either all players share one limit or players can dodge the limits. |
| `STATIC_DIR` | Folder of the web client. Empty: API only. |
| `SITE_DIR` | Folder of the built website. Empty: no website, the game is at the top address. Without the line, `apps/site/dist` is served if it was built. The website is then at `/` and the game under `/play/`. See [Website](WEBSITE.md). |
| `PUBLIC_URL` | The one address the server is known from outside, such as `https://example.com`. Requests that come in under another name are sent there. Set it when the website is served, because the progress of the game is kept per address. |

They can be real environment variables or lines in `.env`.

## Connecting the apps

The web client uses the server it came from. Phone and desktop apps need its address: set `VITE_SERVER_URL=https://play.example.com` when building them, or let players enter it under Settings, Online server. It must be `https`, because phones refuse unprotected connections from the app.

## Operating it

- Watch `GET /api/health`. It fails when PostgreSQL cannot be reached, and reports `store: false` when Redis cannot.
- Redis may be lost at any time: the only cost is that games running at that moment end if the server also restarts.
- One process handles all games. Measured on a small machine: 400 players at 100 tables made 1,900 turns a second with 30 ms delay, far more than people produce. See [ARCHITECTURE.md](ARCHITECTURE.md) for going beyond one process.
- Player reports are in the table `reports`; see [DATABASE.md](DATABASE.md).
- Accounts have no email address, so a forgotten password cannot be reset by the player.
