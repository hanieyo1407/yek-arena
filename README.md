<p align="center"><img src="brand/yek-arena-logo.png" alt="YEK! Arena" width="560"></p>

# YEK! Arena

**The Next Move Is Yours.**

Fast card battles for two to ten players. Play online in ranked matches, teams and tournaments, with people on the same Wi-Fi without any internet, or offline against the computer. Windows, macOS, Linux, Android, iOS and the browser share one game, so any mix of them can sit at one table.

YEK! Arena is an independent game with its own artwork. It is inspired by UNO, a trademark of Mattel, and is not affiliated with or endorsed by Mattel.

Owned and developed by **Yohane H. Maluwa (Code1407)** and **Wendy C. Panchi**, Malawi. `ymaluwa@gmail.com`, `panchiwendy088@gmail.com`, `+265 994 912 406`, `+265 899 646 817`. Security reports: see [SECURITY.md](SECURITY.md).

## Get it

Every version is on the releases page of this repository.

| Your device | File |
|---|---|
| Windows, Intel or AMD | `YEK-Arena-1.0.0-Windows-x64.exe` |
| Windows on ARM | `YEK-Arena-1.0.0-Windows-ARM64.exe` |
| Mac with Apple silicon | `YEK-Arena-1.0.0-macOS-AppleSilicon.dmg` |
| Mac with an Intel processor | `YEK-Arena-1.0.0-macOS-Intel.dmg` |
| Linux, Intel or AMD | `YEK-Arena-1.0.0-Linux-x86_64.AppImage`, `.deb` or `.rpm` |
| Linux on 64-bit ARM | `YEK-Arena-1.0.0-Linux-aarch64.AppImage`, `.deb` or `.rpm` |
| Android 7 or newer | `YEK-Arena-1.0.0-Android-Universal.apk` |

[Installing](docs/INSTALL.md) explains each of them, and [Platforms](docs/PLATFORMS.md) says which have been built and tried so far. iPhone and iPad need the App Store or TestFlight.

## Run it from the source

You need Node 20.12 or newer.

```sh
npm install
npm run dev:server      # http://localhost:8080 with its own PostgreSQL, nothing else to install
npm run dev:client      # http://localhost:5173, the client with live reload
```

`npm run build` followed by opening http://localhost:8080 serves the finished client **and the official website** from the server itself: the website at `/` and the game at `/play/`.

The website can also be looked at on its own, with the game taken from a running server:

```sh
npm run build:site      # apps/site/dist, needs the browser game built first
npm run preview:site    # http://localhost:8081
```

| Command | |
|---|---|
| `npm run typecheck`, `npm test`, `npm run test:e2e` | The checks. See [Testing](docs/TESTING.md). |
| `npm run build:site`, `npm run preview:site` | The official website. See [Website](docs/WEBSITE.md). |
| `npm run lan` | Hosts a local game without a screen. |
| `npm run brand` | Makes every icon, splash and installer picture again from `brand/yek-arena-logo.png`. |
| `npm run release -- version 1.1.0` | Writes a new version everywhere. See [Releasing](docs/RELEASE.md). |

## Where things are

| Folder | What it is |
|---|---|
| `packages/engine` | The rules: cards, rounds, match formats, computer players, challenges, tournaments, ratings, progress. No screen, no network. |
| `packages/net` | The `Hub`, which runs rooms, matchmaking and tournaments, the protocol and the client that talks to it. |
| `apps/client` | Every screen (React, Tailwind). The same code runs in the browser, in the phone apps and in the desktop app. |
| `apps/site` | The official website: brand, playing in the browser, downloads. It serves the real game under `/play/`. |
| `apps/server` | The online server: accounts, friends, teams, rankings (REST) and games (WebSocket), on PostgreSQL and optionally Redis. |
| `apps/lan-host` | Hosts a local game without a screen, for example on a small computer that stays on. |
| `apps/desktop` | Windows, macOS and Linux app (Tauri 2). |
| `apps/mobile` | Android and iOS app (Capacitor 7) with its own network plugin. |
| `native/lan-core` | The Rust network relay of the desktop app. |
| `brand`, `scripts` | The logo as supplied; the tools that make icons and releases. |
| `tests/e2e` | Browser and desktop app tests of whole games. |

## Read on

- **Players:** [Installing](docs/INSTALL.md), [Platforms](docs/PLATFORMS.md), [Rules and modes](docs/GAME.md), [Changelog](CHANGELOG.md), [Troubleshooting](docs/INSTALL.md#troubleshooting)
- **Building:** [Desktop apps](docs/BUILD-DESKTOP.md), [Phone apps](docs/BUILD-MOBILE.md), [Testing](docs/TESTING.md), [Releasing](docs/RELEASE.md), [Brand](docs/BRAND.md)
- **Inside:** [Architecture](docs/ARCHITECTURE.md), [Protocol](docs/PROTOCOL.md), [REST API](docs/API.md), [Database](docs/DATABASE.md), [the original plan](docs/PLAN.md)
- **Operating:** [Running a server](docs/DEPLOY.md), [the official website](docs/WEBSITE.md), [Security](SECURITY.md)
