Pins that perk bonuses are persisted as effective stats rather than recomputed on the fly.

- `recalcDerivedStats` computes hp/ap from endurance, adds perk effects and clamps current HP.
- takePerk persists derived stats (tough_skin +10 hp_max, quick_hands +3 ap_max).
- applyLevelUp keeps perk bonuses on top of the base curve.
- buildBattleState reads the stored effective stats without double-applying flat bonuses; GET /api/character shows the persisted value.

Fixtures: port-0 Fastify (character+perk routes), :memory: DB. Gotcha: this pins the "store effective, do not re-derive" invariant.
