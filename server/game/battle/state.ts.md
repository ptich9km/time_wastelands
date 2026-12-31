# state.ts

Zod schemas and types for the entire battle state — the source of truth for the
wire format stored in `battle_sessions` and sent over the battle websocket.

Key exports (all `z.infer` types unless noted):
- `HexCoordSchema/HexCoord`, `PositionSchema/Position` (stand/crouch/run/cover),
  `ParticipantKindSchema` (player | mob), `Stats6Schema/Stats6`.
- `ItemConditionSchema/ItemCondition` — per-instance condition (`current`, `max`,
  `base` plus accuracy/magazine/range/damage drift); absent means pristine.
- `EquipmentSchema`, `EffectSchema/Effect` (kind, ttlRounds, payload),
  `AreaEffectSchema` — area effects carry the ×2 telegraph multipliers.
- `ZoneSchema`, `ZoneHpSchema/ZoneHpMap` — per-limb HP (head/torso/arms/legs).
- `PendingAbilitySchema`, `ParticipantMunitionsSchema` (throwables, rockets, infinite).
- `ParticipantSchema/Participant` — the big per-actor record: stats, zones,
  ammo pools (`ammoPools`, `ammoPoolsByItem`, `ammoStart` snapshot), aware/aggro
  radii, movePath, moveSeq, rewards-related fields.
- `pendingAbilitiesOf(participant)` — accessor for pending telegraphed abilities.
- `ObstacleSchema` (blocksLos / blocksMove / blocksMelee / blocksProjectile),
  `BattleMapSchema`, `BattleLogEntrySchema`, `BattleCrateSchema`,
  `BattleForageSchema`.
- `BattleContextSchema/BattleContext` — missionId, missionRunId, missionWave,
  missionRoom, missionScaleDelta, missionStealth, hostCharacterId, dungeon info,
  locationId, mode.
- `BattleStatusSchema` (active | victory | defeat | fled), `HealLimitSchema`,
  `BattleStateSchema/BattleState` — participants, turnOrder, currentActorId,
  phase, round, roundDeadlineAt, map, log, crates, forageables, apCosts
  (copied from battle.json — the engine never reads AP costs elsewhere).
- `sideOf(participant)` — side or default 'player'.

Gotcha: all stats are >= 0 (players may have per/intel 0); mobs are validated >= 1
in mobs.json. The `ammoStart` snapshot is what post-battle ammo settlement
deducts from — never regenerate it mid-battle.

v1.99.7: `movePath` cap raised 16 -> 32 so a player batch walk fits.
