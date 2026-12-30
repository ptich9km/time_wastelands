# mobs.ts

Zod schemas for data/mobs.json: mob definitions used by spawns,
dungeons, blockades and the battle engine.

Exports:
- `AIProfileSchema` — aggressive/coward/brute/skirmisher/pack/
  support plus v1.93 `guard` (hold-ground activity allies).
- `MobStatsSchema` — six stats, 1..80; every stat at least 1.
- `MobAttackSchema` — min/max damage, pen %, range (1 = melee),
  optional burst (human NPCs inherit their weapon's burst),
  optional damageType (physical/energy/radiation).
- `MobLootSchema` — guaranteed + rare weighted entries.
- `MobEquipmentSchema` — real armor for human actors; ordinary
  mobs omit it.
- `MobMunitionsSchema` — v1.66 finite throwables/rockets;
  `infinite` bosses never drop munitions as loot.
- `MobAbilitySchema` — telegraphed special actions (slam,
  aimed_shot, spore_cloud, heal_allies, rally_allies, laser) with
  cooldown, phase gates, heal/apBonus, laser beam params
  (shortRange pre-beam, width, chargeRounds, pierce, markTarget).
- `EliteConfigSchema`, `MobSchema` (level, hp, optional hpBonus so
  hpMax === calcHpMax(end) + hpBonus, moveAp/attackAp, legacy xp,
  spawnLevelRange, spriteId alias), `MobsFileSchema` (unique ids).

Types: `Mob`, `MobAbility`, `MobsFile`, `MobMunitions`.

v1.96.2: `attack.melee` (optional bool) — reach > 1 that is still a bite/claw
(plague hound lunge). The AI does not kite such mobs as ranged, and the engine
marks their attack `melee` for the client and log wording.
