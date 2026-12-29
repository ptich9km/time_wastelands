# sim-strategy.ts

Long-horizon harness for the strategic OOS layer: runs real
`ensureStrategyTick` passes against a temp DB and prints
map-control snapshots at checkpoints (10/100/300 game days), so
balance changes are judged by the board shape over time instead
of a single tick.

Env knobs: `SIM_SCENARIO` (bubble10 | bubble100 | nobubble100 |
long | all), `SIM_DAYS` (default 300), `SIM_DAY_MS` (default
GAME_DAY_MS = 15 real minutes; pass 86400000 for 24h days),
`SIM_DIAG=1` to dump per-location owners, garrisons and hostile
borders.

Internals:
- `controllerCounts(db)` — locations per controller plus the
  12x12 map-cell wash replicating the client's nearest-location
  rendering, so the printed board matches what players see.
- `run(label, bubbleId, days)` — seeds strategy state
  (`ensureStrategySeeded`), fast-forwards ticks, prints faction
  totals and recent feed events per checkpoint.

Scenario bubbles (e.g. bubble100) pre-seed one faction with an
advantage to test catch-up dynamics.
