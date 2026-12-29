# pvp-timer.ts

v0.96 PvP round timer: only battles with player-controlled participants on both
sides get a 60-second deadline per round; solo and co-op are untimed.

- `PVP_ROUND_SECONDS` / `PVP_ROUND_MS`.
- `isPvpBattle(state)` — living (or listed) players on both sides; mobs are
  ignored.
- `pvpRoundDeadline(now?)` — ISO deadline one round out.
- `stampPvpDeadline(previous, next, now?)` — keeps the deadline stable inside a
  round and resets it when the round advances; non-PvP and finished battles
  carry no deadline (field stripped).
- `pvpDeadlineMs(state)` — parsed epoch ms or null.
- `isPvpDeadlineDue(state, now?)` — only in `player_turn` of an active PvP
  battle; `service.expirePvpRound` acts on this.

Pure time helpers over the state; the deadline lives in
`BattleState.roundDeadlineAt`.
