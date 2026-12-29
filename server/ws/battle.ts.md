# server/ws/battle.ts

## Purpose
WebSocket battle channel (Stage 6a). The server owns all rules; the client
sends only a Zod-validatable action. Route: `/ws/battle/:battleId`.

## Exports
- `battleWebsocketPlugin(app)` — upgrade auth via `resolveUpgrade`; participant
  check in account mode; reconnect clears `disconnectedAt`, disconnect stamps it.
- `broadcastToRoom(battleId, message)` — send to all sockets in the room.
- `closeBattleRoom(battleId, state, rewards?)` — sends `end` with per-viewer
  rewards (accepts `BattleRewards` or `{ characterId: rewards }`), closes sockets.
- `schedulePvpTimer(app, battleId, lang?)` — one server-authoritative timeout
  per active PvP round (unref'd, deduplicated by deadline).
- `runPvpTimeout(app, battleId, lang?)` — expires a due PvP round now; shared
  by timer, WS `timeout` message and REST.

## Protocol
- In: `{type:'action', action}` (Zod `ActionSchema`), `{type:'timeout'}`, `ping`.
- Out: `state`, `update` (state + log entries), `end` (+rewards), `error`
  (localized via `battle.error.*`, missing keys fall back to `invalid_action`).

## Gotchas
- Every action runs inside `runWithCharacter` so sync writes land in the right
  character context; `preClose` terminates sockets so `tw> stop` never hangs.
