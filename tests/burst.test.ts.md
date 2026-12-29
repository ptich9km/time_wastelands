# burst.test.ts — companion

Server-side battle suite pinning v0.2-A4 burst fire: several shots per attack
with accuracy spread and early stop.

- Item data: `machine_gun` burst 5, `rusty_carbine` 3, `sawnoff` 2; single-shot
  weapons default to burst 1.
- Accuracy penalty: first shot free, each next shot adds
  `accuracyPenaltyPerShot` (config pins penalty 5, maxBurst 5); a roll between
  the two thresholds only lands the first shot.
- Through `applyAction`: burst spends one AP and one charge per shot, stops
  early when charges run out (`no_ammo` at zero) or when the target dies,
  preserving remaining ammo; burst 1 fires without burst_start/burst_end log
  events; `runEnemyTurn` mobs never burst.

Fixtures: real game data from `data/` (fs) and real i18n; engine runs in
memory, no DB. Gotcha: weapon `burst` values come straight from
`data/items.json`.
