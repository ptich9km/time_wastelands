# migrate-npc-stats.py

One-time migration of `data/mobs.json` to the player stat-derived HP formula:
for every mob, END is chosen from a level band (1-7) adjusted by combat role
(boss/brute +1, fragile/pack -1, clamped 1-8), then
`hpBonus = hp - (50 + 5 * end)` so the preserved `hp` stays exact. Other stats
are untouched.

- Implements the standing invariant: NPC `hpMax = calcHpMax(end) + hpBonus`.
- Idempotent: re-running recomputes the same `hpBonus` (the formula depends on
  the unchanged `hp` field, not on previous output).
- Output: `data/mobs.json` only (adds/updates `stats.end` and `hpBonus`).
- Safe to re-run; no i18n or assets involved.
