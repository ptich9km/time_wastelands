# formulas.ts

Stage 5b: battle math — pure functions, all RNG injected. No actions, no map,
no AI. Config numbers (hit/damage/armor/pen/distance/xp/burst) come in as
arguments from `battle.json` via `service.ts`; nothing here reads the DB.

- `hitChance(params)` → `HitChanceResult` — PER/AGI ratio accuracy (ratio floor
  `MIN_ACCURACY_RATIO` 0.2 so PER 0 cannot lock out shooting), distance falloff,
  stance, effect modifiers, perk/profession flat bonuses; returns clamped
  chance plus component breakdown.
- `burstAccuracyPenalty(burstIndex, config)` — per-shot burst degradation.
- `rollDamage`, `rollCrit`, `applyCrit` — damage range, crit chance/multiplier.
- `getArmorAngle` → `'front'|'side'|'back'` from attacker/target geometry.
- `armorAbsorb(params)` — per-zone armor absorption; **final damage may be 0**
  (logged as a hit with `meta.damage: 0`) — no minimum-1 rule, do not add one.
- `damageAfterArmor`, `rollPenetration(pen, rng)`, `damageWithPenetration` —
  pen bypasses part of the absorb.
- Injury constants: `LIMB_BREAK_CHANCE` 0.05, concussion/arm-broken hit
  penalties, leg-broken dodge/move penalties.
- `initialZoneHp(hpMax, torsoHp?)` → `ZoneHpMap`.
- `hasEffect` / `effectNumber` / `effectMultiplier` / `effectMinMultiplier` —
  effect payload aggregation (multiplicative and clamped variants).
- `applyZoneDamage(state..., options)` → `ZoneDamageResult` — applies damage to
  one zone with effect modifiers and limb-break rolls.
- `xpForKill` / `xpToNextLevel` / `applyLevelUp` — XP curve and level-up
  application; `STAT_POINTS_PER_LEVEL = 6` (12 at creation, STAT_MAX 50) — do
  not change the rate.

Consumed by the engine and by `sync.ts` (level-up path).
