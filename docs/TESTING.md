# Testing

```sh
npm run typecheck
npm test                    # engine, hub, server, local network, translations, documentation
npx playwright install chromium-headless-shell
npm run test:e2e            # whole games in the browser and, if set up, the desktop app
```

Nothing needs to be installed beforehand: the server tests start their own PostgreSQL. Parts that need more are skipped when it is missing:

| For | Do |
|---|---|
| The desktop relay | `cargo build --release --manifest-path native/lan-core/Cargo.toml` |
| A desktop relay for another system | Its path in `LAN_BRIDGE`, for example a script that starts `lan-bridge.exe` with Wine |
| The Android relay | `apps/mobile/relay-java/build.sh /tmp/relay-java`, then `JAVA_RELAY=/tmp/relay-java npm test` |
| Redis | A `redis-server` on the PATH, or its path in `REDIS_SERVER` |
| The desktop app | Linux: build it, then `WEBDRIVER=WebKitWebDriver DESKTOP_APP=<path of yek-arena> npm run test:e2e -- desktop`. Without a desktop session (Xvfb, SSH), put `dbus-run-session` in front; otherwise closing one copy also ends the other |

## What is covered

| Area | Where | Highlights |
|---|---|---|
| Rules | `packages/engine/test` | Every card and setting, formats, brackets, ratings, all 36 challenges. 2,000 random games under random rules must finish without losing or copying a card. |
| Hosting | `packages/net/test` | Rooms, reconnection, computers covering for lost players, repeated and outdated moves, floods, tournaments from start to champion, restart in mid-match. |
| Website | `apps/site/test`, `tests/e2e/site.test.ts` | The copies of the game's rules, colours and figures the website shows; the words of the pages (nothing invented, no emoji, no empty link); the built website (every page, one heading, no broken link or picture, no file offered that does not exist); and the website opened in a browser while the real server serves it: accessibility, the menu, PLAY NOW opening the real game, the game opening inside the page. |
| Server | `apps/server/test` | Accounts, friends, teams, ranked matchmaking, rankings, challenges, a public cup, forfeits, 400 players at once. The bundled server as its own process through a planned restart and a crash, with and without Redis. |
| Secrecy | all of the above | Every message sent to every test player is searched for cards that player should not know. |
| Local network | `apps/lan-host/test` | Matches, dropped connections and restarts between the Rust, Java and Node relays in every pairing, and discovery between Rust and Java. |
| Screens | `tests/e2e/app.test.ts` | First start, practice, a challenge, tournaments, online play with several people, teams, local play including a host that disappears. |
| Layout | `tests/e2e/layout.test.ts` | Every screen from 320 px phones to desktops, in three languages, light, dark and large text: nothing cut off, WCAG 2.1 AA rules by axe. |
| Desktop app | `tests/e2e/desktop.test.ts` | Two copies of the packaged Linux app find each other and play without a server. Results are still there after a restart, and a copy from before the name YEK! Arena hands its saves over. |
| Brand | `apps/client/test/brand.test.ts` | No old name on any screen, the logo in its own proportions, the icons in every size. |
| Releases | `scripts/test/release.test.ts` | File names, versions, the check of the processor inside a package, the workflow and the names in the documents. |

## Measured

On a machine with two processor cores and 2 GB of memory:

- 400 players at 100 tables: 1,924 turns a second, event-loop delay 30 ms at the 95th percentile. The players were connected in memory, so network cost is not included.
- Random games: half end within 105 moves, 99 % within 3,500.

## Not tried yet

Nobody should read the list above as more than it is. [Platforms](PLATFORMS.md) says for every package whether it was built and started. In short, the Android, iPhone, Windows and macOS apps have never been started. These have not been done either:

- **Running the workflows in `.github/`.** They only passed `actionlint`.
- **Local games between two real devices over Wi-Fi.** All local network tests ran on one computer.
- **Building the container image.**
- **Playing over the internet** through a real proxy and with real delays.

[BUILD-MOBILE.md](BUILD-MOBILE.md#try-this-on-real-devices-before-a-release) has a short list of things to try on real devices.
