# add-level-missions.mjs

v1.37: generates 66 randomized enlistment-office missions (3 per level 1-22).
Each mission has `randomized: true`: stored room `mobIds` are placeholders and
the live enemy roster is rolled at battle start from the level pool. Objectives
are eliminate (60%), assassinate (22%) or survive (18%).

- Deterministic: mulberry32 with fixed seed `0x66c0ffee`, so re-runs produce
  identical output.
- Outputs: `data/missions.json` (legacy authored missions preserved first,
  then generated `level_NN_K`), `data/i18n/{ru,en}.json`.
- Idempotent by regeneration: existing `mission.level_*` i18n keys are deleted
  before the new set is written, so key count stays consistent; the 20 authored
  missions are never touched.
- Fee is computed from the actual kit value; rewards scale with level (money,
  reputation, tokens, ammo/med items).
- Gotcha: throws if any level has no mobs in `data/mobs.json`.
