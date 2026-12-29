# mission-scale.ts

v1.36 enlistment-office operations scale with an overleveled character: a
character above `maxLevel` can repeat a lower band for rank, and its monsters
rise by the overshoot.

- `MAX_MISSION_MOB_LEVEL = 22` — hard level cap for scaled mobs (already-strong
  reserve/high-level mobs never drop).
- `missionScaleDelta(mission, characterLevel)` — levels above the mission's
  authored `maxLevel`; 0 inside the band. Stored in
  `BattleState.context.missionScaleDelta`.
- `scaleMobForMission(mob, delta)` — shifts one mob template up by `delta` while
  preserving its relative level: stats clamped to STAT_CAP 50, damage ×
  mult^0.9, penetration +1.5/level, HP × mult^1.15, END/HP re-derived via
  `npc-stats.ts`.

`service.ts` computes the delta at battle start and every wave applies it
(`waves.ts`); `battleVictoryXp` in the engine divides XP by `1 + delta` so low
missions are not the best farm.
