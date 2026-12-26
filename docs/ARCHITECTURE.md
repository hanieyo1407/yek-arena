# Architecture

## One host, three places

`packages/net/src/hub.ts` is the only thing that decides what happens in a game. It runs

- **inside the app** for practice, challenges and solo tournaments,
- **inside the hosting player's app** for local network games,
- **on the server** for online games.

Clients speak one protocol to it (see [PROTOCOL.md](PROTOCOL.md)). Offline the messages are function calls; on a local network they travel through a native relay; online through a WebSocket. The screens use one `Session` object and do not know which of the three they are talking to, apart from a label that tells the player.

```
 screens ── Session ── GameClient ──┬─ function calls ────────────── Hub (this app)
                                    ├─ native relay ── ws:// ─────── native relay ── Hub (host's app)
                                    └─ wss:// ─────────────────────── Hub (server) ── PostgreSQL, Redis
```

This is why offline and local play need no account and no internet: nothing in their path belongs to the server.

## The relay

A web view cannot listen for connections, and may not open `ws://` from a secure page. Each platform therefore has a thin relay that accepts connections, dials out, announces and finds games. It forwards text and knows no rules.

| Platform | Relay | Sockets | Discovery |
|---|---|---|---|
| Windows, macOS, Linux | `native/lan-core` (Rust) | tokio-tungstenite | mdns-sd |
| Android | `apps/mobile/android/.../Relay.java` | Java-WebSocket | JmDNS |
| iOS | `apps/mobile/ios/App/App/Relay.swift` | Network framework | NWBrowser, NWListener |
| Node | `apps/lan-host/src/bridge.ts` | ws | none, or the Rust relay |

There are three independent ways to join: discovery, the address `ip:port`, and a **LAN code**. The code is the host's private address in a short form with a check symbol, so it works without any lookup. The interface never calls a typed address "discovered".

Limits that come from the systems and cannot be programmed away:

- iOS suspends apps that leave the screen. A hosting iPhone gets about half a minute, then the game pauses until the app is opened again. Android keeps a foreground service for this.
- Guest networks and some hotspots isolate devices from each other. Nothing on such a network can connect; the app says so instead of pretending.
- A browser can join by address when the page itself is not served over https, and can never host or discover.

## State and reconnection

There are no partial updates. After each accepted move every player receives a full picture of what *they* may see, plus the events needed for animation. A lost message can therefore never leave somebody with a wrong table.

Every request carries an id. If the connection drops before the answer, the client sends the same request again and the hub repeats its stored answer instead of acting twice. Moves also name the state they were made against and are refused when it is old.

A player who disappears keeps the seat. After 20 seconds a computer plays for them and hands the seat back when they return. The hub can write its whole state out and be restored from it: the server does so every two seconds and on shutdown, and a local host does so on its own device, so both survive a restart in the middle of a match.

## Secrecy and fairness

- `viewFor` and `redact` (`packages/engine/src/view.ts`) are the only way out for game state. Other players' cards and the draw pile leave the host as numbers only. The tests read every message sent to every test player and fail on any card they should not know.
- Computer players receive the same view as a person in that seat.
- Shuffling uses the system's cryptographic random source and an unbiased Fisher-Yates shuffle.
- Every incoming message is checked against a strict schema; unknown fields are dropped and unknown requests refused.
- A local host is somebody's own device, whose owner could inspect its memory. Local results therefore never count towards online rankings.
- Only online matches in which every seat is a person are rated. The same opponents can change each other's rating at most five times in 24 hours.

## Rating

Elo with a start of 1200. In matches with more than two sides each side is compared with every other side, and the sum is divided so that a table is worth about as much as a duel. The first 20 rated games move the rating faster. Registered teams have their own rating. Casual, computer and local matches never touch it.

## Growing

One server process holds all running games in memory. In a test 400 players at 100 tables were handled without noticeable delay (figures in [TESTING.md](TESTING.md)). To go beyond one process, run several servers behind different addresses, or split rooms by code in front of them; accounts and rankings can already be shared through PostgreSQL. This is not built.

| `apps/site` | The official website. See [Website](WEBSITE.md). |