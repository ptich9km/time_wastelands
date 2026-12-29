# access.ts

v0.92 battle access check: with accounts, only participants may read a battle
state or subscribe to its websocket.

- `isBattleParticipant(state: Pick<BattleState,'participants'>, characterId)` —
  true when `characterId` matches a player-kind participant's `refId` (compared
  as strings, so numeric ids work).

Zero-account legacy mode stays localhost-only at the auth layer; this module is
not responsible for that.
