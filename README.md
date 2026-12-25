# Survive the Island — online expedition

An unofficial, self-hosted multiplayer implementation of the **2024 Zygomatic base game** for 2–5 friends. Original SVG artwork, responsive interface, room codes, live updates, private hands, server-side rules, reconnects, and disk persistence. No accounts, API keys, npm packages, database, or build step required.

## Run

Install Node.js 22 or newer, then run in this folder:

```sh
npm start
```

Open <http://localhost:3000>. Create an expedition and invite friends using its six-letter code or link. The host starts when 2–5 players are present. Each player should use their own browser profile or device; a browser keeps one saved seat per room. You can return to saved rooms from the home screen.

For friends on the same Wi-Fi, use `http://YOUR-COMPUTER-LAN-IP:3000` instead of `localhost`. Keep the server running and allow incoming connections to port 3000 when prompted by your OS. `localhost` links work only on your own computer: open the site using the LAN/public address before copying invitations.

For friends elsewhere, run this server on a Node-capable host/VPS or a container platform. It requires a long-running process and writable persistent storage; a static hosting service cannot run it.

## Docker

```sh
docker compose up --build -d
```

The named `island-games` volume preserves games across container restarts. Alternatively:

```sh
docker build -t survive-island .
docker run -d --name island -p 3000:3000 -v island-games:/app/data survive-island
```

For a hosted Node service, set its start command to `npm start` and mount a persistent disk at `/app/data` (or set `DATA_DIR` to the disk's actual path). The platform can provide `PORT`; the server listens on `0.0.0.0` by default. Run **one instance**. In-memory live connections and local JSON storage do not support horizontal replicas.

Use HTTPS for an internet-facing host so private seat keys travel encrypted. With a reverse proxy, preserve `Host`, disable buffering for `/api/rooms/*/events`, and allow long-lived responses. Example Nginx location:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_http_version 1.1;
    proxy_buffering off;
    proxy_read_timeout 1h;
}
```

There is no external analytics, CDN, font service, or media dependency.

## Play

1. Alternate placing adventurers. Choose a treasure from your manifest and click a land tile. Memorize your values and positions: the server hides them once setup ends.
2. Alternate placing rafts on empty water next to land.
3. On your turn, select a piece and click an adjacent space. You have up to three movements. Swimmers may swim once per turn. Select a passenger and press **Select its raft** to move all passengers together.
4. Use any of your previously collected abilities during the action phase. For Dolphin or Paddles, select the piece, click a 1–2-space path, then press **Play**. Attack and boarding choices pause a path; surviving pieces resume their second step afterward.
5. Press **Finish actions**, then sink a highlighted tile. Beaches go first, forests next, mountains last. Effects resolve immediately; abilities go into your private hand.
6. Roll the creature die and move a matching creature. You can stop a shark/kaiju after its first step. Interactions end creature movement automatically.
7. Respond when prompted for repellent, seats, kaiju interaction order, pushed adventurer destinations, or displaced creature movements. Other players wait for the choice.
8. The third volcano or the rescue/loss of all adventurers ends the game. Rescued treasure determines the winner; ties share victory. Download the final game record from the results screen.

**How to play** opens an in-game guide containing the turn sequence, abilities, tile effects, creatures, and scoring.

## Rules and implementation notes

Reference: [publisher and official English rules](https://www.zygomatic-games.com/discover-survive-the-island/), [English PDF](https://content.cmpl.org/bg/SurviveTheIsland.pdf). The entire eight-page base rulebook and its FAQ were reviewed. Expansions are excluded.

Implemented: 16 beach / 16 forest / 8 mountain tiles with the printed effect/ability distribution, 5 starting serpents, 6 sharks, 2 kaijus, 12 rafts, alternating setup, fifth-player shared setup spaces, doubled crews/rafts for two players, hidden treasure, three movements, swimming limits, tied-majority raft control, boarding choices, all five abilities, repellent interruptions, creature movement and forced displacement, sinking order, whirlpools, volcano blockers, two-tile sinking for exhausted crews, shared victory, and immediate end conditions.

### Deliberate differences and limits

- The board coordinates, rescue corners, departure island, and starting creature spaces were reconstructed from the official setup illustration. Artwork is original.
- Two-player allied colors are displayed as a single player color; their 20 adventurers and four starting rafts behave as one crew.
- The host is first player. The table can decide who should host using the rulebook's suggested first-player convention.
- Creature die faces are equally distributed across the three creature types. Adventurers have two copies each of values 1–5 per crew of 10.
- A creature with no legal neighboring destination cannot move and is skipped when rolling. A creature trapped during forced displacement is returned to supply; an adventurer with no valid push destination is lost. The rulebook does not explicitly resolve these blocked-space situations.
- Players who disconnect keep their seat. There are no bots, timers, spectators, in-game chat, or automatic replacement players. A pending response waits for that player to reconnect.
- Seat keys are saved in this browser's local storage and the server's private save files. Keep the `data` directory private and backed up. Clearing browser storage loses access to that seat; the host can recover the matching key from the server save if necessary. Room codes are invitations, not passwords.

## Validation

```sh
npm test
```

The Node test runner exercises rule transitions, private serialization, invalid actions, edge-case interactions, and complete randomized expeditions for 2, 3, 4, and 5 players. Integration tests start an isolated server and check multiplayer state, authentication, stale-action rejection, rejected-action rollback, event streaming, and restart persistence. No production save files are touched by tests.

## Configuration and files

- `PORT` — default `3000`.
- `HOST` — default `0.0.0.0`; use `127.0.0.1` for a machine-only preview.
- `DATA_DIR` — default `./data` relative to the app directory; persistent, private JSON room saves.
- `game.mjs` — rules engine and player-specific views.
- `server.mjs` — HTTP API, authenticated server-sent events, validation, and ordered atomic disk writes.
- `public/` — buildless browser interface and original SVG illustrations.
- `test/` — engine and server tests.

The server authorizes every action by a random private seat token, applies it to a cloned state, and only commits valid actions. State versions reject stale/concurrent moves. Hidden values and tile backs never enter live client responses. Clients reconnect with authenticated streaming; secrets do not appear in invitation URLs.

Saved games are not automatically deleted. There is a 500-room server limit and modest per-IP request limiting suitable for private friends' games. Administrative cleanup is a server-owner operation while the server is stopped. This is a private-game implementation, not a public matchmaking service.

Survive the Island is designed by Julian Courtland-Smith and published by Zygomatic / Asmodee. This project is an unofficial fan implementation and is not affiliated with or endorsed by the publisher. No original game artwork or copied rulebook text is distributed.
