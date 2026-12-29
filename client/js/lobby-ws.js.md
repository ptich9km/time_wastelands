# lobby-ws.js

WebSocket transport for the LAN lobby (`/ws/lobby`). One shared socket per tab; screens subscribe to events/status instead of owning the socket.

Exports:
- `connectLobby()` / `reconnectLobby()` / `disconnectLobby()` — lifecycle; `manualClose` suppresses auto-reconnect on deliberate disconnects.
- `sendMessage(message)` — send when open.
- `getStatus()`, `onEvent(handler)`, `onError(handler)`, `onStatus(handler)` — status is `{ state, online }` with states `offline | reconnecting | online | lost`.

Behavior: ping every 30 s keeps proxies alive; reconnect with 2 s delay, max 5 attempts, then state `lost`. Membership is never restored on reconnect — the server drops it on disconnect, so the screen resets its lobby view when the socket returns.
