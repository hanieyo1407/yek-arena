# Security

YEK! Arena is owned and developed by **Yohane H. Maluwa (Code1407)** and **Wendy C. Panchi**, Malawi.

**Report a security problem to both owners:**

- `ymaluwa@gmail.com` · `+265 994 912 406`
- `panchiwendy088@gmail.com` · `+265 899 646 817`

Please write in English, French or Portuguese. Say what you found, where (the website, the online server, the game in a browser, one of the apps), and how to see it again. A proof of idea helps; please do not run a test that deletes or changes the progress of other players, and please give us time to put it right before it is described in public. YEK! Arena has no bug bounty and pays no reward; reports are answered by the owners themselves.

## What is in this project, and what that means for a report

| Part | What it keeps |
|---|---|
| The online server (`apps/server`) | Accounts: name and a password kept only as a scrypt hash, with no e-mail address. Guests, sessions (60 days), friendships, teams, finished online matches, challenge progress, player reports, and the state of games that are running. Addresses in memory only, for rate limits. |
| The website (`apps/site`) | Nothing. No cookies, no analytics, no advertising, no third-party script. The font is served from the website itself. |
| The game in a browser (`apps/client`) | Everything in the storage of that browser (`localStorage`, keys `yek:`). Nothing is sent anywhere except, for online play, to the server it belongs to. |
| The desktop and phone apps | The same as the game in a browser, plus local network play inside the network itself. |

The full list of what is stored is in the privacy page of the website (`apps/site/src/pages/privacy.tsx`), which is a draft until the owners approve it.

## Already known and not a secret

- The Windows installer of version 1.0.0 is **not signed**, so Windows warns before it runs. Check the SHA-256 sum of a download against `SHA256SUMS.txt` of the release ([Installing](docs/INSTALL.md)).
- Accounts have no e-mail address, so a forgotten password cannot be reset by the player; the owners can remove an account on request.
- Player reports are stored in the database, and there is no screen for reading them yet; they are read by the operator directly ([Database](docs/DATABASE.md)).

## Running a server

[Running a server](docs/DEPLOY.md) describes the settings that matter for safety: `TRUST_PROXY` behind exactly one proxy, `PUBLIC_URL` so that the game keeps its progress under one name only, and HTTPS in front of everything.
