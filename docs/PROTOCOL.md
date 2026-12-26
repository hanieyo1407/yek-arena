# Game protocol

One protocol for all three places a game can run: JSON text messages over a function call (offline), over `ws://` on the local network, or over `wss://…/ws` online. The types and the checks are in `packages/net/src/protocol.ts`, which is the authority. The version is `PROTOCOL`, now **1**; host and client must have the same one.

## Requests

A client sends `{ "i": "<id>", "t": "<type>", ... }`. The host answers `{ "t": "ok", "i", "d"? }` or `{ "t": "err", "i", "code", "msg" }`, where `msg` is a sentence for the player.

- `i` is up to 40 characters and new for every request. Repeating a request with the same `i` returns the stored answer and does nothing twice, so a client can safely repeat it after a lost connection.
- Unknown types and invalid fields are refused with `BAD_INPUT`. A message may have 16 KB.
- A client may send 30 requests at once and 10 a second on average (`SLOW_DOWN`), and 6 chat lines or emotes in 10 seconds.

| Type | Fields | What it does |
|---|---|---|
| `hello` | `proto`, and online `token`, or locally `pid`, `secret`, `name`, `avatar`, `frame` | Must come first. Locally `secret` (16 characters or more) proves later that it is the same device. |
| `ping` | | Send one every few seconds. 15 seconds of silence count as disconnected. |
| `sync` | | Asks for the current room and game again. |
| `lobby` | `on` | Starts or stops the list of open rooms and tournaments. |
| `create` | `config?`, `challenge?`, `bots?`, `botLevel?` | Opens a room and sits down in it. |
| `join` | `code`, `spectate?` | |
| `leave` | | Leaving a running match is a loss. The same goes for a match found by the queue or set by a tournament, even before it has started: a computer takes the seat. In a tournament `tEnter` brings the player back. |
| `ready` | `ready` | |
| `config` | `config` | Host only, before the match. |
| `seat` | `side` | Changes team. |
| `bindTeam` | `side`, `teamId` | A captain or member enters their registered team for a side. |
| `kick` | `pid` | Host only. A removed player cannot come back. |
| `addBot`, `removeBot` | `level`, `side?`; `pid` | Host only. |
| `start` | | Host only, when everybody is ready. |
| `again` | | Ready for another match with the same people. |
| `move` | `v`, `move` | See below. |
| `chat` | `text`, `team?` | `team` sends to your own team only. |
| `emote` | `id` | `wave`, `nice`, `oops`, `laugh`, `think`, `hurry`, `angry`, `gg`. |
| `invite` | `pid` | Invites a friend to your room. Online only. |
| `queue`, `unqueue` | `mode`: `duel`, `table`, `casual`, `team2`, `team3`, `team4` | Matchmaking. Online only. |
| `tCreate` | `name`, `format` (`single`, `double`, `robin`), `visibility`, `teamSize`, `max`, `match?`, `startsAt?` | Opens a tournament. |
| `tJoin`, `tLeave` | `id`, `team?`, `teamId?` | `id` is the tournament's id or its code. |
| `tStart`, `tCancel`, `tBot`, `tRemove` | `id`, and `level` or `entrant` | Organiser only. |
| `tWatch` | `id`, `on` | Follows a bracket. |
| `tEnter` | `id` | Goes to your table when your match is called. |

### Moves

`move` is one of

```
{ t: 'play', card, color?, target?, uno? }   color for wild cards, target when a 7 swaps hands, uno to call YEK! with the card
{ t: 'draw' }  { t: 'pass' }  { t: 'uno' }  { t: 'catch', target }
{ t: 'challenge' }  { t: 'accept' }          answers to a Wild Draw Four
```

The call is named `uno` in moves, saved games and counters. It is the original name, kept because saved games and older clients depend on it; players only ever see "YEK!".

`v` is the version of the state the player was looking at. An old one is refused with `STALE`, so a slow phone cannot act on a table that has changed. Calling YEK! and catching somebody are exempt, because they are races by nature.

## What the host sends

| Type | Content |
|---|---|
| `welcome` | `you`, `mode` (`online`, `lan`, `local`), `hostName`, `now` (the host's clock, for timers). |
| `rooms`, `tourneys` | Lists for the lobby. |
| `room` | The room with its seats, settings and phase; `null` with a `reason` when you are no longer in it. |
| `game` | `view`: everything you may know about the match. `ev`: what just happened, for animation. |
| `result` | Final places, and your XP, rating change, achievements and challenge progress. |
| `queue` | Your place in matchmaking. |
| `tourney` | A tournament with its bracket and running tables. |
| `chat`, `emote`, `invite`, `notice` | |
| `social` | Friends or teams changed: fetch them again over REST. |
| `bye` | The host is closing the connection for good. Do not reconnect. |

`game` always carries the complete view. A client that missed messages needs only the next one, or `sync`.

### What a client never receives

`view.hand` holds only the receiver's cards. Other players appear as `count`. The draw pile is `drawCount`. `draw` events name the cards only to the person who drew them. Hands appear in `reveal` when the round is over. Spectators get the view of nobody (`you: null`).

## Refusals

| Code | Meaning |
|---|---|
| `HELLO_FIRST`, `VERSION`, `AUTH`, `NO_ID`, `ID_TAKEN` | The introduction failed. |
| `BAD_INPUT`, `SLOW_DOWN`, `BUSY`, `ERROR` | The message was invalid, too many were sent, the host has reached a limit, or it failed. |
| `STALE` | The table changed meanwhile. The next `game` message shows how. |
| `NO_GAME`, `ROUND_OVER`, `NOT_PLAYING`, `NOT_YOUR_TURN`, `NO_SUCH_CARD`, `NOT_ALLOWED`, `NEED_COLOR`, `NEED_TARGET`, `MUST_PLAY`, `ALREADY_DREW`, `CANNOT_PASS`, `NO_UNO`, `NO_CATCH`, `NO_CHALLENGE` | The rules do not allow that move. `NOT_ALLOWED` is also used when a person may not do something in a room or tournament. |
| `NO_ROOM`, `FULL`, `KICKED`, `NO_SPECTATORS`, `CLOSED`, `IN_MATCH`, `IN_ROOM`, `PRIVATE` | Joining failed. |
| `NOT_HOST`, `NOT_SEATED`, `NOT_READY`, `UNEVEN`, `TOO_FEW`, `TOO_MANY`, `NO_SIDE`, `NO_BOT`, `NO_PLAYER`, `NOT_IN_TEAM`, `LOCKED`, `CHAT_OFF` | Not possible in this room right now. |
| `NOT_ONLINE`, `GUEST`, `NO_QUEUE`, `NOT_FRIENDS`, `OFFLINE` | Needs the online server, an account, a friend, or the other person to be there. |
| `NO_TOURNAMENT`, `NO_MATCH`, `ALREADY_IN`, `NOT_IN`, `NEED_TEAM`, `TOO_SMALL`, `BAD_TIME` | Tournaments. |

`TIMEOUT` and `CLOSED` can also be raised by the client itself when no answer arrives.

## Local network

**Announcement.** A host is a WebSocket server on port 7777, or the next free one up to 7792. It announces the service `_yekarena._tcp` over mDNS (Bonjour) with these TXT entries, all text:

| Key | Meaning |
|---|---|
| `id` | Random id of this host, so that a restarted host is recognised. |
| `proto` | Protocol version. Clients show hosts with another version as incompatible. |
| `players`, `seats` | People at the table and places in total. |
| `state` | `lobby`, `match` or `ended`. |
| `cups` | Open tournaments. |

The host updates the entries when the room changes and withdraws the service when it stops.

**Address.** `ws://<ip>:<port>`. A guest can type it in full or in part (`192.168.1.20`, `192.168.1.20:7778`).

**LAN code.** The same address in 6, 7 or 9 characters, from the 32 symbols `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`. The number behind it is the private range, the host part of the address and the port offset; the last symbol is a remainder modulo 29 that catches typing mistakes. `lanCode` and `parseLanCode` in `packages/net/src/lan.ts` have no dependencies and can be copied.

**Limits.** A frame may have 64 KB, and a host accepts 40 connections. Traffic is not encrypted. It contains no passwords, but somebody who can read the traffic of your Wi-Fi could see cards.

**Identity.** There are no accounts. Every device makes up a `pid` and a `secret` once. The host ties a seat to the pair, so nobody can take a seat by copying a visible `pid`.
