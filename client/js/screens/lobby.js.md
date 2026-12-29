# lobby.js

LAN lobby screen: create/join/list/ready/leave plus a connection indicator and manual reconnect. The server owns all lobby state; this module only renders `LobbyView` payloads pushed over `/ws/lobby` (`lobby-ws.js`).

- `renderLobby(root, options)` — options: `character`, `onCharacterUpdated`, `onBattle(battleId)`, `inviteId` (?lobby= link), `inviteTarget` (right-click invite from players-nearby). Builds the shell once, subscribes to WS events, `connectLobby()`.
- `disposeLobbyScreen()` — unsubscribes, closes the socket, drops module state.
- `hasLobbyRoom()` — true while this client is inside an open room (used by the router/nav).
- `inviteRefFromInput(value)` / `inviteCodeOf(id)` / `inviteLinkFor(lobbyId, network)` — invite helpers: accept a full URL, raw id or short code; the code is the first 8 chars uppercased; the LAN link needs `network.lanEnabled` + urls.

Event model (`handleEvent`): `lobby:created/joined/update/started/event` mutate `state.lobby` (update/started filtered to the current room), `lobby:battle` hands off to `onBattle`, `lobby:left` resets and refetches the list, `lobby:list` refreshes summaries (`toSummary` normalizes full views into summary shape). `handleStatus` on reconnect resets membership — the server drops it on close — and refetches. Pending intents: `pendingInvite` auto-joins once the socket is online (`tryAutoJoin`); `pendingTarget` creates a coop room for 5 and then POSTs `inviteLobbyPlayer` (`tryCreateForTarget` → `sendPendingTargetInvite`).

Actions go over the WS (`sendMessage`): create (name, max 1–5 players, coop/pvp), join, ready, leave. Invite box shows the short code + LAN link with clipboard copy (navigator.clipboard with execCommand fallback); `?lobby=` is stripped from the URL after a successful join. Errors map through `KNOWN_ERRORS` to `ui.lobby.error.<code>`.

Gotchas:
- Module-level `state`/`ui` singletons: `renderLobby` reuses existing state across screens; only dispose clears it.
- `hadOnline` flag distinguishes first connect from reconnect (membership never survives).
- Lobby creation by invite-target happens even without the room UI being visible — it re-enters via `renderLobby` options.
