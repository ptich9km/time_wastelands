# npc-stats.ts

NPCs use the player stat system (v1.57). Canonical mapping between legacy mob HP and the derived formulas.

## Exports
- `NpcRole` = 'normal' | 'brute' | 'boss' | 'fragile'; `NPC_MIN_END = 1`, `NPC_MAX_END = 8`.
- `npcEndForLevel(level, role)` — END by level band (<=2:1 ... <=22:6, else 7); boss/brute +1, fragile -1, clamped.
- `npcRoleFromMob(mob)` — boss_candidate tag / brute ai / pack ai -> role.
- `npcHpMax(end, hpBonus) = calcHpMax(end) + hpBonus`; `npcHpBonus(hp, end)` — inverse (flat bonus from legacy HP); `npcApMax(end) = calcApMax(end)`.
- `mobNpcHpMax(mob)`, `mobNpcApMax(mob)` — read straight off a mob definition.
- `withNpcHp`, `withNpcEndAndHp` — normalize mob rows to the stat-derived shape (used by patrols, actors, agents).

## Gotchas
- AP is a pool: NPCs take multiple actions per turn while AP covers the costs.
- Migrated data keeps old HP readings by storing the computed `hpBonus`.
