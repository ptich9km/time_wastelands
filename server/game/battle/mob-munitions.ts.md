# mob-munitions.ts

v1.66 NPC munitions for launchers and thrown explosives. Human NPCs get grenades
by level (molotovs from level 8), launcher owners get finite rockets; only
bosses may have infinite ammo.

Constants: `MOB_GRENADE_MIN_LEVEL` 4, `MOB_MOLOTOV_MIN_LEVEL` 8,
`MOB_LAUNCHER_MIN_LEVEL` 8, explosive min round 2 / min distance 2, 3-turn
cooldowns, radius 1, max one active explosive per side,
`MOB_EXPLOSIVE_DAMAGE_MULT = 2` (v1.80: on top of the shared ×2 telegraph — an
NPC explosive costs the thrower two of its own turns and is fully visible, so
doubling makes leaving the zone a real decision; NPC blasts also hit their own
side since v1.72).

- `FACTION_LAUNCHERS` — per-faction RPG/M launcher ladders ordered by character
  gate (soviet/usa/europe/china, levels 6..22).
- `isLauncherItem(item)` — weapon tagged launcher or rocket.
- `isBossMobTags(tags)` — `boss_candidate` check.
- `patrolLauncherIdForLevel(mobId, level)` — best ladder launcher for a faction
  patrol mob.
- `deriveMobMunitions({level, tags, weapon, launcher?, explicit?})` — explicit
  `munitions` override level-based defaults; infinite only for bosses.
- `pickLauncherForLevel(items, level, {factionId?, maxStr?, maxPrice?})` — best
  allowed launcher; faction-tagged preferred, then international copies, then
  untagged (a factionless owner never gets faction-tagged gear).
- `mobExplosiveActionCost(source, item, config, attackCost)` — AP cost matching
  engine charges; rockets pay the attack cost, throwables their item apCost.
- `mobRocketReloadCost(config)` — `apCosts.reloadHeavy` (default 7).

The AI consults these before firing (see `blastHitsAllies` in `ai.ts`); the
engine applies radius/cooldowns/damage mult inside `runEnemyTurn`.
