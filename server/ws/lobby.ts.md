# server/ws/lobby.ts

## Purpose
LAN lobby over `/ws/lobby` (v0.3): create/join/ready/start/leave with an in-memory store, a game-master directive timer, and shared battle starts (co-op vs mobs, PvP with alternating sides).

## Exports
- Types: `Lobby`, `LobbySession` (started party identity; no battle state), `GmEventState`, `LobbyView` (inviteCode = first 8 chars of the id), message and event unions, `LobbyError`.
- Constants: `LOBBY_MIN_PLAYERS = 1`, `LOBBY_MAX_PLAYERS = 5`, `GM_EVENT_INTERVAL_MS = 120_000`, `LOBBY_PING_TIMEOUT_MS = 60_000` (silent clients close with code 4001).
- `ensureLobbyStore(app)` — registry keyed by the shared HTTP server in a WeakMap (Fastify encapsulation gives sibling plugins separate stores).
- `resolveLobbyRef(store, ref)` — full id or unique case-insensitive prefix. `lobbyWebsocketPlugin` — protocol; options overridable in tests.

## Behavior
- `lobby:start` creates a `LobbySession`, picks the first directive and starts a 2-minute timer attaching events to the active battle banner.
- `lobby:battle:start` (host only) starts one big battle (32x16) via `startBattle` in the host's character context; co-op rolls a location-weighted mob pool (fallbacks: level-neighbors, `pipe_rat`); PvP alternates sides; late joiners start `disconnectedAt`.
- Empty lobbies are deleted; a leaving host is inherited by the earliest joiner. `preClose` stops timers and terminates sockets.
