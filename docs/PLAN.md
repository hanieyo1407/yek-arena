# Implementation plan and architectural risks

The workspace was empty at the start, so there was no existing code to preserve.

## The decision everything else follows from

There is **one authoritative host implementation** (`packages/net`, the `Hub`) and it runs in three places:

| Play mode | Where the Hub runs | How clients reach it |
|---|---|---|
| Offline / practice | inside the app, in memory | in-process transport |
| LAN / hotspot | inside the hosting player's app | native WebSocket relay + mDNS |
| Online | Node.js server | `wss://` |

The client only ever talks the one protocol, so it cannot tell the three apart except by capabilities.
Offline and LAN never touch the internet because their Hub is in the app.

## Risks, and how each one is handled

| # | Risk | Handling |
|---|---|---|
| R1 | A WebView cannot open a listening socket, so a phone cannot host from JavaScript alone. | A thin native relay per platform (Rust, Java, Swift) accepts sockets and forwards text frames to the TypeScript Hub. The relay knows no game rules, so rules cannot drift between platforms. |
| R2 | mDNS is often blocked: guest Wi-Fi, AP isolation, some hotspots, VPNs. | Three independent ways in: discovery, manual `ip:port`, and a short **LAN code** that encodes the host address itself and so needs no discovery or lookup. The UI never calls a manual address "discovered". |
| R3 | Browsers block `ws://` from an `https` page (mixed content); iOS adds ATS. | Native builds use the native WebSocket *client* in the relay instead of the WebView's. A plain browser is told it cannot host or discover. |
| R4 | Android multicast is filtered in power-save; iOS needs a local-network permission. | `MulticastLock` + `WifiLock` while hosting or browsing; `NSLocalNetworkUsageDescription` + `NSBonjourServices` on iOS. |
| R5 | A phone that hosts and is then backgrounded suspends its WebView and stalls the game. | Screen kept awake while hosting; clients detect silence through heartbeats, show "host not responding" and retry; the Hub is snapshotted so a restarted host resumes the same match. iOS cannot host in the background: documented as a platform limit. |
| R6 | State desync between clients. | No deltas. Every accepted move sends each player a full redacted snapshot plus the events needed for animation. A missed message can never leave a client wrong. |
| R7 | Duplicate or replayed actions after a reconnect. | Every request has an id, and the host replays the stored answer for an id it has already processed. Moves also carry the state version they were made against. |
| R8 | Leaking hidden cards. | One function builds what a player may see. Tests walk every message sent to every player and fail on any card they should not know. AI opponents receive that same redacted view, so they cannot cheat. |
| R9 | A LAN host can technically read its own app's memory. | Inherent in host-authoritative play and stated plainly. LAN results therefore never count towards online rankings. |
| R10 | Leaderboard manipulation. | Only matches played on the online server are rated; opponents come from matchmaking or tournaments; repeated pairings stop paying rating. |

## Order of work

1. Engine: cards, rules, rounds, match formats, AI, challenges, tournaments, ratings (with tests).
2. Hub, protocol, client session, offline play.
3. LAN: Node, Rust, Java and Swift relays, discovery, LAN codes, reconnection.
4. Online server: accounts, PostgreSQL, matchmaking, friends, teams, tournaments, leaderboards.
5. Client interface for all 17 screens, phone and desktop layouts.
6. Packaging: Android, Linux and the Windows installer built on Linux; macOS and iOS (and Windows on Windows) through CI on their own systems.
7. End-to-end, security and performance tests; documentation.
