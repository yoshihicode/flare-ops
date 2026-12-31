![FLARE OPS screenshot](./docs/images/screenshot.png)

# 🔥 FLARE OPS

English | [日本語](./README.md)

[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Durable Objects](https://img.shields.io/badge/Durable_Objects-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/durable-objects/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![three.js](https://img.shields.io/badge/three.js-WebGL-000000?logo=threedotjs&logoColor=white)](https://threejs.org/)
[![cf CLI](https://img.shields.io/badge/cf_CLI-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/cf/)
[![License](https://img.shields.io/badge/License-MIT-blue)](./LICENSE)

**A tactical FPS for the browser. Online matches run entirely on the Cloudflare free plan.**

- Live demo: https://flare-ops.yoshihicode.workers.dev/
- Platform: desktop browsers (keyboard and mouse). The UI is in English or Japanese: it follows the browser language at first, and the button at the top right of the menu switches it.

## 🎯 About this project

This project is a **sample of building a stateful application with Cloudflare Workers and Durable Objects**.

- One lobby Durable Object keeps the room list in SQLite storage
- One Durable Object per room keeps the members, the host, the settings, kicked browsers and the password hash, and relays messages using the **WebSocket Hibernation API**
- State cleanup: a new host is chosen when the host leaves, and alarms remove disconnected sockets and abandoned rooms
- Only browsers checked by **Turnstile** can create or join rooms (a signed session cookie after the check)
- Designed to stay within the free tier (few incoming messages, idle rooms hibernate)

The game itself (bots, bullets, hits, rules) runs in the browser of the player who created the room. The Durable Objects only hold the room's state and relay messages. For a server-authoritative sample, where the Durable Object runs the game, see [FLARE TANKS](https://github.com/yoshihicode/flare-tanks).

## Contents

- [Features](#️-features)
- [Controls](#-controls)
- [Architecture](#️-architecture)
- [Project structure](#-project-structure)
- [Setup](#️-setup)
- [Configuration](#️-configuration)
- [Deployment](#-deployment)
- [Free tier notes](#-free-tier-notes)
- [Known limitations](#-known-limitations)
- [License](#-license)

## ⚙️ Features

- 🗺️ 11 maps: a truss-bridge valley, a high-rise citadel, an underground dock and elevated harbor, a metropolis, a 10-floor tower, a 3-floor office complex, a jungle village on stilts, a country town, a desert village, a chemical plant and a subway station, with height differences and indoor/outdoor routes.
- 🏁 8 modes: Elimination (rounds), Capture the Flag, Domination, Team Deathmatch, Free-for-All, Extraction, Base Defense and Foxhunt.
- 🔫 Carbine, PDW, marksman rifle (3–6x scope), shotgun, squad automatic weapon (bipod when prone) and pistol. Ammo by magazine, grenades and smoke. Pick a different primary for each respawn or round.
- 🌐 Multiplayer: room list, password-protected rooms, chat, kicking, joining in progress (TDM, Domination, CTF) and bots in empty slots. Team Deathmatch, Elimination, Domination and CTF are supported.

### 🎮 Controls

| Action | Key |
| --- | --- |
| Move / sprint | WASD / Shift |
| Fire / aim down sights | Left click / right click |
| Crouch / prone | C / Z or X |
| Lean left / right | Q / E |
| Vault, small jump | Space |
| Reload / fire mode | R / B |
| Switch weapon | 1 / 2 |
| Next deploy weapon (while down) | 1–5 |
| Grenade / smoke | G / T |
| Loot, take a flag, treat a teammate | F |
| Bandage | H |
| Scope zoom (M110) | Mouse wheel |
| Chat (online) | Enter |
| Pause menu | Esc |
| Performance and network overlay | F8 |

## 🏗️ Architecture

```mermaid
flowchart LR
    Host["Host's browser<br/>runs the game (bots, bullets, rules)"] -- "static files" --> Assets["Workers Static Assets"]
    Guest["Guest's browser"] -- "static files" --> Assets
    Host -- "/api/*" --> Worker["Worker<br/>session check, routing"]
    Guest -- "/api/*" --> Worker
    Worker -- "siteverify" --> Turnstile["Turnstile"]
    Worker --> Lobby["Lobby DO (1)<br/>room list"]
    Worker -- "WebSocket" --> Room["Room DO (per room)<br/>members, host, relay<br/>Hibernation"]
    Room -- "head count, status" --> Lobby
    Lobby --- LStore[("SQLite storage<br/>rooms")]
    Room --- RStore[("Storage<br/>settings, kicked browsers,<br/>password hash")]
```

A single Worker is the only entry point:

- **Static files** (the built client) are served by Workers Static Assets. Only `/api/*` runs the Worker code (`run_worker_first`).
- **`POST /api/session`** verifies a Turnstile token with siteverify and sets a signed session cookie (only when Turnstile is on).
- **`GET/POST /api/rooms`** lists rooms from the lobby Durable Object, or creates a room. Creating needs a session.
- **`/api/rooms/:id/ws`** is a WebSocket to that room's Durable Object. The Worker checks the session before forwarding; the room checks the password and the kick list.

### Messages during a match

```mermaid
sequenceDiagram
    participant G as Guest
    participant R as Room DO
    participant H as Host

    G->>R: st (own position and stance, 20 per second)
    R->>H: forward
    G->>R: ev (fired, threw, healed)
    R->>H: forward
    H->>H: hits, damage, bots and rules
    H->>R: snap (everyone's positions, scores, objectives, 20 per second)
    R-->>G: broadcast
    H->>R: ev (hit, kill, respawn point)
    R-->>G: to one player or everyone
```

### How each Cloudflare product is used

| Product / feature | What it is used for |
| --- | --- |
| **Workers** | Entry point: routes `/api/*` to the lobby and room Durable Objects. |
| **Workers Static Assets** | Serves the built client as a single-page application. |
| **Durable Objects (lobby)** | One instance. Keeps the room list (host, head count, status, locked or not), updated by reports from the rooms. |
| **Durable Objects (rooms)** | One instance per room. Holds members and teams, the host, room settings, match status, kicked browsers and the password hash, and relays messages between the host and the guests. |
| **WebSocket Hibernation API** | A waiting room with no traffic hibernates and uses no free-tier duration. Per-socket data (ID, name) is kept in the WebSocket attachment. |
| **Durable Objects storage (SQLite backend)** | Keeps the lobby's room list and each room's settings across hibernation. Required on the free plan. |
| **Durable Objects alarms** | Every 30 seconds a room checks for dead sockets and removes itself when empty. The lobby drops rooms that haven't reported for 75 seconds. |
| **Turnstile** | Checks for automated clients before creating or joining a room. The room list needs no check. |

### Design notes

- 🧠 **The host's browser runs the game; the Durable Object manages state.** The single-player engine is reused as is, and the Durable Object's CPU time and duration stay small. In exchange, everyone depends on the host's PC and connection, and the host must be trusted.
- 🗂️ **The Durable Object owns the room state.** Members, teams, the host and whether a match is running are decided by the room and sent to everyone. If the host leaves, the match ends and the longest-connected player becomes the new host.
- 💰 **Few incoming messages, any number of outgoing ones.** Incoming WebSocket messages count as one request per 20; outgoing ones are free. Guests send their state 20 times a second and the host sends a snapshot 20 times a second; the Durable Object does the broadcasting. Bots run inside the host and send nothing.
- 😴 **Idle rooms rest.** Waiting rooms hibernate, and a room is deleted when its last member leaves.
- 🎯 **Hiding latency.** The host records everyone's position for 0.6 seconds, and a guest's bullet is checked against where the target was on that guest's screen (up to 0.3 s). Other soldiers are drawn 90–260 ms in the past, depending on packet timing and jitter.
- 🙈 **Background tabs keep running.** When the host's tab is hidden, a Web Worker timer keeps the game simulating (only drawing stops).
- 🔒 **No plain-text passwords.** Only a SHA-256 hash salted with the room ID is stored. Kicks are tied to a per-browser ID.
- 🤖 **One bot check per session.** A Turnstile token can be verified only once, so after a successful check the Worker sets a signed session cookie (`fo_session`, HMAC-SHA256, 60 minutes, `HttpOnly; SameSite=Strict; Path=/api`), and creating and joining are checked against it. The widget is normally hidden (`interaction-only`) and appears only when Cloudflare wants the player to interact. If the cookie has expired, the page checks again and retries once.
- 🤝 **Shared types and rules.** Message types, settings validation and the protocol version live in `src/net/protocol.ts`, used by both the client and the Worker.

## 📁 Project structure

```
flare-ops/
├── cloudflare.config.ts    # Worker, static assets, Durable Objects (Lobby / Room), limits, Turnstile modes
├── vite.config.ts          # Client build and the Cloudflare Vite plugin (builds and runs the Worker too)
├── package.json            # dev / dev:turnstile / build / preview / deploy / test
├── public/icons/          # Favicon and app icons (generated by scripts/make-icons.mjs)
├── scripts/
│   └── make-icons.mjs      # Draws the icons (npm run icons, no dependencies)
├── docs/
│   ├── spec.md             # Detailed game specification (Japanese)
│   └── images/             # Images for the README
├── server/
│   └── worker.ts           # Worker routes, the Lobby and Room Durable Objects
├── src/
│   ├── App.tsx             # Whole UI (title, HUD, single/multiplayer switch)
│   ├── components/         # Briefing, HUD, minimap, multiplayer screens
│   ├── i18n/               # Language detection and Japanese/English text (tx)
│   ├── net/
│   │   ├── protocol.ts     # Message types and validation shared with the Worker
│   │   ├── session.ts      # WebSocket connection, room actions, traffic stats
│   │   └── turnstile.ts    # Turnstile widget and getting a session
│   └── game/
│       ├── engine.ts       # Game loop, player, bot AI, modes, multiplayer sync
│       ├── worldMap.ts     # Map generation (terrain, buildings, colliders, walkable surfaces)
│       ├── maps/           # Per-map builders
│       ├── *Layout.ts      # Per-map placement data
│       ├── navGrid.ts      # Bot path finding
│       ├── hitboxes.ts     # Per-body-part hitboxes
│       ├── concealment.ts  # Concealment by bushes, grass and camouflage nets
│       ├── weapons.ts      # Weapon stats
│       └── tuning.ts       # Tuning values (GAME_TUNING)
└── tests/                  # Map, movement, path finding and rule tests; server and Turnstile E2E tests
```

## 🛠️ Setup

The project uses the Cloudflare CLI ([`cf`](https://developers.cloudflare.com/cf/)) and the [Cloudflare Vite plugin](https://developers.cloudflare.com/workers/vite-plugin/) for development and deployment (both are dev dependencies). The configuration is in `cloudflare.config.ts`.

### Prerequisites

- Node.js 22 or later (cf doesn't run on Bun)
- A Cloudflare account (the free plan is enough) — only needed to deploy
- A Turnstile widget — only needed to deploy (see [Deployment](#-deployment))

### 1. Clone and install

```bash
git clone https://github.com/yoshihicode/flare-ops.git
cd flare-ops
npm install
```

### 2. Run it

```bash
npm run dev      # http://localhost:3000
```

The Worker and its Durable Objects run inside the Vite dev server, in the same runtime as production (workerd). Single player and multiplayer both work from this one command: open two browser tabs, create a room in one and join from the other. No Cloudflare login is needed, and Turnstile is off, so it works without an internet connection.

Room data is stored locally in `.cloudflare/state`, separate from the production Durable Objects.

To check the production build locally:

```bash
npm run build && npm run preview      # http://localhost:3000
```

### 3. Try it with Turnstile on (optional)

```bash
npm run dev:turnstile                 # = vite --mode turnstile
```

This starts with Turnstile on, using Cloudflare's [test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) (they always pass and work on localhost). It really calls siteverify, so it needs an internet connection. Your production keys are not used. The settings for each mode are in `cloudflare.config.ts`.

### 4. Tests

```bash
npm run lint          # type check (client, Worker, cloudflare.config.ts)
npm test              # builds every map headlessly and checks floors, ramps, colliders, walk grids, rules and hitboxes
npm run test:server   # multiplayer server E2E test (run while npm run dev is running)
```

The Turnstile and session cookie test runs against a mode that replaces siteverify with a local mock (only the dummy token passes), so it works without access to Cloudflare:

```bash
npm run dev -- --mode turnstile-test  # in another terminal
npm run test:turnstile
```

On the dev server, debug views are available too: F7 (hitboxes), F9 (walk grid and bot paths) and F10 (path to where you aim).

## ⚙️ Configuration

### Server limits (`env` in `cloudflare.config.ts`)

| Name | Default | Description |
| --- | --- | --- |
| `MAX_PLAYERS_PER_ROOM` | `8` | Maximum human players per room; the room creator picks within this range |
| `MAX_BOTS_PER_ROOM` | `20` | Maximum bots per room (split so the teams are even) |

### Secrets and Turnstile

| Name | Kind | Description |
| --- | --- | --- |
| `TURNSTILE_SITE_KEY` | secret | Turnstile site key (public: sent to the browser). **Turnstile is off when it's not set** |
| `TURNSTILE_SECRET_KEY` | secret | Turnstile secret key (used for siteverify) |
| `SESSION_SECRET` | secret | Key for signing the session cookie (a long random string) |
| `TURNSTILE_SITEVERIFY_URL` | tests only | URL used instead of siteverify (for the `--mode turnstile-test` mock). Never set it in production |

In production the three are Worker secrets (not written in `cloudflare.config.ts`). Locally, `cloudflare.config.ts` sets test values only in `--mode turnstile` / `--mode turnstile-test`. If the site key is set but the secret key or the signing key is missing, the Worker refuses to create or join rooms (`turnstile-misconfigured`) instead of running unprotected.

### Gameplay

| What | Where |
| --- | --- |
| Bot behavior, reactions, weapons, ammo | `GAME_TUNING.bot` (`src/game/tuning.ts`) |
| Bot spotting (time to notice, concealment) | `GAME_TUNING.bot.spot` |
| Graphics qualities (resolution, shadows, low-FPS hint) | `GAME_TUNING.render` |
| Elimination (team size, rounds, time limit) | `GAME_TUNING.elimination` |
| CTF (flags, respawn, time limit) | `GAME_TUNING.ctf` |
| Hitboxes and damage | `GAME_TUNING.hitbox` / `GAME_TUNING.damage` |
| Weapon stats | `src/game/weapons.ts` |
| Network rate and lag compensation | `NET_SEND_INTERVAL`, `LAG_COMP_MAX_SEC` etc. in `src/game/engine.ts` |

## 🚀 Deployment

### 1. Sign in and deploy

```bash
npx cf auth login
npm run deploy                        # = cf deploy (builds, then uploads)
```

The game will be available at `https://flare-ops.<your-subdomain>.workers.dev`. The Durable Object classes are created from `exports` in `cloudflare.config.ts` (`storage: "sqlite"`, required on the free plan). To build and run the checks without uploading, use `npx cf deploy --dry-run`.

### 2. Create a Turnstile widget

1. In the Cloudflare dashboard, open **Turnstile** and add a widget.
2. Under **Hostname Management**, add the hostname the game will be served from (no `https://` or path):
   - `<your-subdomain>.workers.dev` for the default Workers URL (subdomains are included, so this covers `flare-ops.<your-subdomain>.workers.dev`)
   - Or your own domain
3. Choose **Managed** as the widget mode (the page renders it with `interaction-only`, so it only shows up when needed).
4. Copy the **Site Key** and the **Secret Key**.

### 3. Register the secrets

Type the values with `read -rs` so they don't end up in your shell history. Register the site key last: with only the site key set, creating and joining rooms is refused.

```bash
read -rs V && npx cf workers secrets update TURNSTILE_SECRET_KEY --worker flare-ops --type secret_text --text "$V"   # paste the Secret Key, Enter
npx cf workers secrets update SESSION_SECRET --worker flare-ops --type secret_text --text "$(openssl rand -base64 32)"
read -rs V && npx cf workers secrets update TURNSTILE_SITE_KEY --worker flare-ops --type secret_text --text "$V"     # paste the Site Key, Enter
unset V
```

Secrets take effect when registered. After your next `npm run deploy`, check that `turnstileSiteKey` in `https://flare-ops.<your-subdomain>.workers.dev/api/config` still shows the site key (Turnstile still on). To run without Turnstile, register none of the three.

### Logs

```bash
npx cf observability tail --worker flare-ops
```

Workers Logs (`observability`) is enabled in `cloudflare.config.ts`.

When you change the multiplayer message format (`src/net/protocol.ts`), `npm run deploy` updates the client and the Worker together.

## 💰 Free tier notes

- Durable Objects on the free plan allow 100,000 requests and 13,000 GB-s of duration per day. Incoming WebSocket messages count as one request per 20 messages; outgoing messages are free.
- With 4 players, the host's snapshots (20 per second) and three guests' states (20 per second each) make 80 messages per second, or 4 requests per second: about 7 hours of play a day. With 2 players, about 14 hours.
- A room in a match never hibernates because messages keep flowing. Duration allows about 28 hours of one room per day (at 128 MB), so the request limit is usually reached first.
- The host's F8 overlay shows the estimated requests per hour and how long the free tier would last.
- Limits reset at 00:00 UTC. On the free plan, exceeding a limit results in errors, not charges.

Free tier limits may change. Check the [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) page before relying on these numbers.

## 🧩 Known limitations

- The host's browser runs the game, so the host must be trusted (the host can cheat), and the host's PC and connection affect everyone.
- The match ends when the host leaves (the room stays and another member becomes the host).
- Traffic between guests and the host goes through the Durable Object, which adds latency compared with a direct connection.
- There is no login and no per-IP limit on creating rooms. Turnstile covers creating and joining rooms only; the room list (`GET /api/rooms`) is public.
- Kicks are tied to a per-browser ID, so a kicked player can come back from another browser or a private window. Use a password as well to keep someone out.
- Only Team Deathmatch, Elimination, Domination and CTF work online (Free-for-All, Extraction, Base Defense and Foxhunt are single player only).
- Desktop only (no touch controls).

## 📄 License

[MIT](./LICENSE)
