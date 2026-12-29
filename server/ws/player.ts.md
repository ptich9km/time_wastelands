# server/ws/player.ts

## Purpose
Per-character push channel (v0.61): interlude offers, lobby invites, trade
updates/results, chat lines. The server never trusts this socket for game
state — it only pushes; answers come back over REST where the auth hook runs.

## Exports
- `playerWebsocketPlugin(app)` — handles `/ws/player` upgrades
  (`resolveUpgrade` rejects unauthenticated ones), registers a `preClose` hook
  that terminates sockets (otherwise `tw> stop` hangs) and removes the upgrade
  listener.
- `pushToCharacter(characterId, message)` — fan-out to all of a character's
  open sockets (used by lobby invites, trade and chat).
- `isCharacterConnected(characterId): boolean`.
- `PLAYER_TICK_MS = 20_000` — how often a connected character is checked for a
  new interlude card.
- Push payload types: `LobbyInvitePush`, `Trade*Push`, `ChatMessagePush`
  (bot lines carry a template + params instead of human text so the client
  renders them in the viewer's language).

## Gotchas
- The first card waits `INTERLUDE_FIRST_DELAY_MS` (30 min) per connection; the
  offer generation runs inside `runWithCharacter` so repos see the right id.
- Client messages are limited to `{type:'ping'}` → `pong`.
