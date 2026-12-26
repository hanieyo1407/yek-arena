# The official website of YEK! Arena

`apps/site` is the brand website, the place to play in a browser and the page that sends people to the right download. It is part of this project and is built from it: the game on the website **is** the game of this repository, not a picture of it.

Owned and developed by **Yohane H. Maluwa (Code1407)** and **Wendy C. Panchi**, Malawi.
Questions about the website or the game: `ymaluwa@gmail.com`, `panchiwendy088@gmail.com`, `+265 994 912 406`, `+265 899 646 817`.
Yohane H. Maluwa on GitHub: `hanieyo1407`.

Nothing in this document says the website has been deployed. It describes how it is built and how it is put on an address. **No deployment has been made or verified yet**; the repository address and the domain are still to be filled in (see [What is left to fill in](#what-is-left-to-fill-in)).

## How the website and the game belong together

| Part | Where it is | What it does |
|---|---|---|
| The website | `apps/site`, built to `apps/site/dist` | Eight plain HTML pages, one script, one stylesheet, its own pictures and fonts. |
| The game in the browser | `apps/client`, built to `apps/client/dist` | The real game. The same code is inside the desktop and phone apps. |
| The online service | `apps/server` | Accounts, rooms, rankings. Answers the website's `GET /api/status` and `GET /api/leaderboard/top`, and carries every online match over `/ws`. |

Three ways of putting them on an address:

1. **One server, one address (the usual way).** The server of YEK! Arena serves the website at `/` and the game under `/play/`:

   ```sh
   npm run build            # builds the game, the server, the LAN host and the website
   SITE_DIR=apps/site/dist npm start     # http://localhost:8080
   ```

   `SITE_DIR` is the folder of the built website. Without the line, `apps/site/dist` is used when it has been built, so `npm run build && npm start` is enough. See [Running a server](DEPLOY.md). With Docker, set `SITE_DIR=/app/site/dist` in `.env`; `docker-compose.yml` passes it through.

2. **The website on its own host, the game on the game server.** Build the website with `SITE_SERVER=https://play.example.com` and publish the folder `apps/site/dist` on any static host. The website then shows the game from that address and asks that address for its figures. The game allows this in its content policy (`GAME_POLICY` in `apps/server/src/server.ts`).

3. **The website only, without a game.** Not possible and not intended: `build.ts` stops with a message when `apps/client/dist` has not been built.

## Addresses

| Address | What is there |
|---|---|
| `/` | Home: the arena, the six things it is made of, screenshots of the real game. |
| `/browser/` | Playing in the browser, with the game itself inside the page. |
| `/play/` | **The game.** The built client of this project, unchanged. |
| `/features/` | Every mode, taken from the code of the game. |
| `/downloads/` | Downloads, by system and processor. Only files that exist are offered. |
| `/releases/` | The releases and the changelog. |
| `/about/`, `/privacy/`, `/terms/` | The brand and the two owners; the drafts of the legal pages. |
| `/robots.txt`, `/sitemap.xml`, `/site.webmanifest`, `/og.png` | What browsers and search engines ask for. `/play/` is kept out of search engines: it is the game, not a page to read. |

Every page is a plain HTML file made when the website is built. In a browser React takes the page over without loading it again, and only the code of the page that is being looked at is fetched (the first page needs about 68 kB of script and 6 kB more; the whole site is 116 kB of script compressed).

## Building it

```sh
npm run build:site        # = npm run build -w @yek/site  →  apps/site/dist
npm run preview:site      # http://localhost:8081, the website on its own, with the game and /api taken from a running server on 8080
```

The build needs the browser game to be built first (`npm run build -w @yek/client`); it says so and stops when it is missing.

| Variable | |
|---|---|
| `SITE_REPOSITORY` | `owner/name` on GitHub. Empty (the default) means: nothing is published yet, and no file is linked anywhere. |
| `SITE_URL` | The public address of the website, `https://…`. Used for canonical links, share previews and `sitemap.xml`. Empty: they are left out. |
| `SITE_SERVER` | The address of the online server when the website is hosted on its own. Empty when the game server serves the website. |
| `SITE_GAME_SERVER` | The address the game in the browser talks to, when that is not the address it came from. |
| `SITE_PLAY` | Where the game is, with its closing slash. `/play/`. |
| `SITE_GOOGLE_PLAY`, `SITE_APP_STORE` | Store pages, as soon as they exist. Empty: "not available yet". |
| `SITE_PUBLISHER`, `SITE_COUNTRY`, `SITE_CONTACT`, `SITE_SECURITY`, `SITE_PRIVACY`, `SITE_OPERATOR`, `SITE_NETWORK_CONTACT` | The names and addresses shown in About, Privacy and Terms. They are set in `apps/site/site.config.json`; the variables win over that file. |
| `SITE_SERVED` | `1` when the game server serves this copy, `0` when it does not. Worked out by itself. |
| `SITE_DIST` | Build into another folder (the tests use it). |

The same settings are in `apps/site/site.config.json`, which is the file to edit. **An address that is given but is not a real address stops the build** with a message, instead of being quietly dropped.

## What is left to fill in

Until these are filled in, the website says what is true: that the thing has not been given yet. Nothing is invented to fill a gap.

1. **`repository`** in `site.config.json` — `owner/name` on GitHub, for example `hanieyo1407/yek-arena`. Until it is set, Downloads and Releases say that no files have been published, and they link to no file and to no source code.
2. **`url`** — the domain of the website, once it is registered and points to the server.
3. **`stores.googlePlay` / `stores.appStore`** — as soon as those pages exist.
4. **Wendy C. Panchi's GitHub address**, in `owners[1].github`.
5. **Privacy and Terms.** Both pages are written as drafts from what the code of this project really does and really stores (no cookies, no analytics, no advertising, accounts without an e-mail address, deletion of an account by the player). They are marked as drafts and have to be read and approved by the owners before the website is announced.

## Downloads and releases

The website reads the GitHub releases of `repository` in the visitor's browser (`https://api.github.com/repos/<owner>/<name>/releases`) and believes nothing else. A file is offered only when its name is exactly a name the release tools of this project give for that version, build and format (`YEK-Arena-<version>-<build>.<format>`, see [Releasing](RELEASE.md) and `scripts/release/targets.ts`). Debug builds and files that merely look similar are never offered. Anything missing is named as missing, with the reason.

So there is nothing to do by hand when a version is published: tag it, let `.github/workflows/release.yml` build and attach the files, and the website shows them on the next visit. The version and the changelog shown without GitHub are the ones in this repository (`package.json` and `CHANGELOG.md`), read when the website is built.

iPhone and iPad have no file to download, because Apple distributes apps through its own store. The website says so and links to the store page once it exists.

## Putting it on an address

The order of things, none of which has been done yet:

1. Register the domain and point its `A`/`AAAA` records at the server.
2. Build: `SITE_URL=https://example.com SITE_REPOSITORY=owner/name npm run build`.
3. Run the server with `SITE_DIR`, `PUBLIC_URL=https://example.com` and a proxy with a certificate in front of it ([Running a server](DEPLOY.md)). Caddy in `docker-compose.yml` obtains the certificate by itself.
4. Check, from outside: `/`, `/browser/`, `/play/` (the game opens), `/api/health`, `/robots.txt`, `/sitemap.xml`, and `https://example.com/about` without the slash answers with a redirect to `/about/`.
5. Look at a share preview of the address in a messenger, and run a Lighthouse or PageSpeed check.

For a CDN or a static host (option 2 above): publish `apps/site/dist` as it is, with `Cache-Control: no-cache` for the HTML and the scripts, and a longer time for `/assets/img`, `/assets/font`, `/assets/brand` and `/assets/icons`. The built folder already carries `_headers` (Netlify, Cloudflare Pages), `_redirects` and `.nojekyll` (GitHub Pages). The game must stay reachable under `/play/` of the same address, which is why option 1 is the one that is tested.

## Security and privacy of the website

- No cookies, no analytics, no advertising, no third-party script. The font is in the folder itself (Archivo, SIL OFL 1.1, `public/assets/font/LICENSE.txt`).
- The content policy of the website allows its own files only, connections to an online server and to `api.github.com`, and the game of its own address inside a frame (`SITE_POLICY` in `apps/server/src/server.ts`; the same policy is in `_headers` of the built folder).
- The game under `/play/` keeps the policy the game has everywhere else (`GAME_POLICY`).
- The website reads the saved progress of the game in the same browser (`localStorage`, keys `yek:`) and, when a session token of the same address is stored, asks `GET /api/me` who it belongs to. The token goes into that one request only.
- Security reports: `ymaluwa@gmail.com` and `panchiwendy088@gmail.com`. See [SECURITY.md](../SECURITY.md).

## Looking at it while it is being made

```sh
npm run build:site && npm run dev:server     # http://localhost:8080: the website with the real game behind it
npm run preview:site                          # http://localhost:8081: the built website alone
npx tsx scripts/site/check.ts http://127.0.0.1:8081 /tmp/site desktop,phone   # a picture of every page, and whatever the console says
```

`scripts/site/screenshots.ts` takes the pictures of the real game that the home page shows, and `scripts/site/assets.ts` makes the brand marks, the share picture and the smaller copies of those pictures again (`npx tsx scripts/site/assets.ts`). The hero picture of the home page is drawn from the game's own card and avatar artwork by `npx tsx scripts/site/hero.tsx`.

## Tests

```sh
npx vitest run apps/site/test          # the copies of the game's rules and figures, and the words of the pages
npx vitest run -c tests/e2e/vitest.config.ts tests/e2e/site.test.ts
```

The second one builds the game and the website, starts the real server with PostgreSQL, opens every page with the server serving it, and checks: no console error, one first-level heading, no sideways scrolling and no serious accessibility problem (axe) on a computer and on a phone, navigation without a new page load, the menu on a phone with the keyboard, **PLAY NOW opening the real game and a practice match starting**, the game opening inside the page, the Downloads page offering no file that is not there, and the content policy of each part.
