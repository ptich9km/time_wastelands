# gm-events.ts

Zod schemas for data/gm-events.json (v0.6-LANb): directives the AI
game master picks from. Declarative on purpose — the director
chooses, the server broadcasts; later stages attach mechanical
effects without changing selection.

Exports:
- `GmEventSchema` — id, i18n keys, weight, tone
  (`calm/danger/loot/mystery`), location-type and danger-band
  filters, party-size bounds, `cooldown` (picks the director
  avoids repeating), battle-aware selection (`battleContext`
  any/in_battle/out_of_battle, `battleMode`, minBattleRound) and
  `effect` (`none` or `spawn_mine_boss`, which requires a mine
  dungeon at the location and skips while a boss is alive).
- `GmEventsFileSchema` — unique ids, min 1 event.
- Types `GmEvent`, `GmEventsFile`.

Refines: minDanger <= maxDanger, minPartySize <= maxPartySize.
