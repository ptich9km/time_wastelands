# server/api/lobby.ts

## Purpose
Public read-only lobby listing for the LAN host (v0.3) — deliberately hides
player IPs; only names and counts leave the host. Plus LAN invite URLs (v1.20)
and player-to-player lobby invites (v1.22).

## Exports
- `lobbyRoutes(app)` — `GET /api/lobby` (summary list), `GET /api/lobby/network`
  (`lanEnabled`, port, candidate URLs), `POST /api/lobby/invite`.
- `lanInviteUrls(port: number): string[]` — non-loopback IPv4 URLs, home-LAN
  ranges (192.168 / 10 / 172.16-31) ranked first.
- `isLanBound(address): boolean` — true when listening beyond loopback.

## Invite flow
- Sender must be in a `waiting` lobby with space; the target must exist, be
  online (`isCharacterConnected` via /ws/player) and not already in a lobby;
  the invite is pushed as `lobby:invite`.

## Gotchas
- The lobby store is shared with `ws/lobby` through `ensureLobbyStore`; the
  invite code is the first 8 chars of the lobby id.
