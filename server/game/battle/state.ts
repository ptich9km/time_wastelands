// Stage 5a: BattleState types — Zod schemas are the source of truth.
// Formulas, actions, hex map rendering, UI — steps 5b–5e and 6.

import { z } from 'zod';
import { ApCostsSchema } from '../../schemas/battle_config';
import { DungeonMineConfigSchema } from '../../schemas/dungeons';

export const HexCoordSchema = z.object({
  q: z.number().int().min(-50).max(50),
  r: z.number().int().min(-50).max(50),
});
export type HexCoord = z.infer<typeof HexCoordSchema>;

export const PositionSchema = z.enum(['stand', 'crouch', 'run', 'cover']);
export type Position = z.infer<typeof PositionSchema>;

export const ParticipantKindSchema = z.enum(['player', 'mob']);
export type ParticipantKind = z.infer<typeof ParticipantKindSchema>;

// All stats >= 0: the player may have per/intel = 0 (mobs are validated >= 1 in mobs.json).
export const Stats6Schema = z.object({
  str: z.number().int().min(0),
  agi: z.number().int().min(0),
  int: z.number().int().min(0),
  end: z.number().int().min(0),
  per: z.number().int().min(0),
  intel: z.number().int().min(0),
});
export type Stats6 = z.infer<typeof Stats6Schema>;

// v0.5: per-instance condition; NULL/absent means the item has never been
// worn or repaired and the base item.durability is still authoritative.
export const ItemConditionSchema = z.object({
  current: z.number().int().min(0),
  max: z.number().int().min(0),
  base: z.number().int().min(1),
  accuracy: z.number().int().min(0).default(0),
  magazine: z.number().int().min(0).default(0),
  range: z.number().int().min(0).default(0),
  damage: z.number().int().min(0).default(0),
});
export type ItemCondition = z.infer<typeof ItemConditionSchema>;

const ArmorConditionSchema = z.object({
  head: ItemConditionSchema.optional(),
  torso: ItemConditionSchema.optional(),
  arms: ItemConditionSchema.optional(),
  legs: ItemConditionSchema.optional(),
});

const ArmorHitsSchema = z.object({
  head: z.number().int().min(0).default(0),
  torso: z.number().int().min(0).default(0),
  arms: z.number().int().min(0).default(0),
  legs: z.number().int().min(0).default(0),
});

// "arms" slot is not used by items.json yet — kept for compatibility.
export const EquipmentSchema = z.object({
  weaponId: z.string().nullable(),
  armor: z.object({
    head: z.string().nullable(),
    torso: z.string().nullable(),
    arms: z.string().nullable(),
    legs: z.string().nullable(),
  }),
  // v0.5: inventory-row identity for post-battle condition writes.
  weaponInventoryId: z.number().int().positive().nullable().optional(),
  armorInventoryIds: z.object({
    head: z.number().int().positive().nullable(),
    torso: z.number().int().positive().nullable(),
    arms: z.number().int().positive().nullable(),
    legs: z.number().int().positive().nullable(),
  }).optional(),
  // v0.40: armor layers add up. Every worn piece covering a zone contributes
  // its effective (quality + condition) value, so the doll total and the damage
  // formula use the same number. `armor` above stays as the top piece per zone
  // for wear and the icon display.
  armorValue: z.object({
    head: z.number().min(0),
    torso: z.number().min(0),
    arms: z.number().min(0),
    legs: z.number().min(0),
  }).optional(),
  // v0.99: energy resistance per zone (separate from physical DR).
  energyArmorValue: z.object({
    head: z.number().min(0),
    torso: z.number().min(0),
    arms: z.number().min(0),
    legs: z.number().min(0),
  }).optional(),
  armorInventoryIdsByZone: z.object({
    head: z.array(z.number().int().positive()),
    torso: z.array(z.number().int().positive()),
    arms: z.array(z.number().int().positive()),
    legs: z.array(z.number().int().positive()),
  }).optional(),
});
export type Equipment = z.infer<typeof EquipmentSchema>;

export const EffectSchema = z.object({
  id: z.string(),
  kind: z.enum([
    'poison', 'bleed', 'stun', 'buff', 'debuff', 'burn', 'smoke', 'flash', 'blind',
    'panic', 'stealth',
  ]),
  ttlRounds: z.number().int().min(0),
  payload: z.record(z.string(), z.unknown()).optional(), // v0.2
});
export type Effect = z.infer<typeof EffectSchema>;

// v0.5-fix: smoke and fire are battlefield areas, not participant buffs. A
// cloud stays where it landed, so a mob that walks out of it stops being
// covered and a mob that walks in becomes covered.
export const AreaEffectSchema = z.object({
  id: z.string(),
  kind: z.enum(['smoke', 'burn']),
  center: HexCoordSchema,
  radius: z.number().int().min(0).max(3),
  ttlRounds: z.number().int().min(0),
  damagePerRound: z.number().int().min(0).optional(),
});
export type AreaEffect = z.infer<typeof AreaEffectSchema>;

// v0.2-A1: separate limb HP. Torso is the character's life; other zones
// disable the participant without killing them.
export const ZoneSchema = z.enum(['head', 'torso', 'arms', 'legs']);
export type Zone = z.infer<typeof ZoneSchema>;

export const ZoneHpSchema = z.object({
  hp: z.number().int().min(0),
  hpMax: z.number().int().min(1),
});
export type ZoneHp = z.infer<typeof ZoneHpSchema>;

export const ZoneHpMapSchema = z.object({
  head: ZoneHpSchema,
  torso: ZoneHpSchema,
  arms: ZoneHpSchema,
  legs: ZoneHpSchema,
});
export type ZoneHpMap = z.infer<typeof ZoneHpMapSchema>;

// v0.5 battle depth: a telegraphed mob action. The target hex is fixed when
// the action is queued, so moving out of the marked area avoids the hit.
export const PendingAbilitySchema = z.object({
  id: z.string(),
  nameKey: z.string(),
  targetHex: HexCoordSchema,
  targetId: z.string().optional(),
  radius: z.number().int().min(0).default(0),
  resolveRound: z.number().int().min(0),
  // Support actions are telegraphed too, but their area is not dangerous.
  harmless: z.boolean().default(false),
  // v1.66: NPC grenades and rocket launchers use the same telegraph flow with
  // a yellow explosive area and a highlighted epicenter.
  explosive: z.boolean().default(false),
  source: z.enum(['ability', 'rocket', 'throwable']).default('ability'),
  itemId: z.string().optional(),
  // v1.07: laser telegraphs use a line instead of a radius. `path` is every
  // hex the beam will hit (including width), `axis` is the centre line drawn
  // by the client.
  shape: z.enum(['circle', 'line']).default('circle'),
  path: z.array(HexCoordSchema).default([]),
  axis: z.array(HexCoordSchema).default([]),
  width: z.number().int().min(0).max(2).default(0),
});
export type PendingAbility = z.infer<typeof PendingAbilitySchema>;

// v1.66: per-participant finite munitions for NPC launchers and throwables.
export const ParticipantMunitionsSchema = z.object({
  throwables: z.record(z.string(), z.number().int().min(0)).default({}),
  rockets: z.number().int().min(0).default(0),
  infinite: z.boolean().default(false),
});
export type ParticipantMunitions = z.infer<typeof ParticipantMunitionsSchema>;

export const ParticipantSchema = z.object({
  id: z.string(), // unique within the battle: "player" | "mob_1" | "mob_2"
  kind: ParticipantKindSchema,
  refId: z.string(), // characterId ("1") for the player, mobId for a mob
  // v0.12: visual alias for high-level mobs that reuse an existing sprite.
  spriteId: z.string().optional(),
  stats: Stats6Schema,
  hp: z.number().int().min(0),
  hpMax: z.number().int().min(1),
  zoneHp: ZoneHpMapSchema,
  ap: z.number().int().min(0),
  apMax: z.number().int().min(0),
  hex: HexCoordSchema,
  position: PositionSchema,
  // v0.2-A2: look direction as a hex index (0=E, 1=NE, 2=NW, 3=W, 4=SW, 5=SE).
  // Used only for the armor angle; it does not affect LOS, movement or cost.
  facing: z.number().int().min(0).max(5),
  equipment: EquipmentSchema,
  effects: z.array(EffectSchema),
  // Stage 5d: rounds left in the weapon magazine. Kept in the battle state so
  // the DB is not touched mid-fight; synced back to inventory at stage 6.
  weaponCharges: z.number().int().min(0).optional(),
  // v0.65: generated human NPCs carry one medkit they may use below 40% HP.
  medkitCharges: z.number().int().min(0).optional(),
  // v1.66: remaining NPC grenades/molotovs and rocket rounds; bosses may be infinite.
  munitions: ParticipantMunitionsSchema.optional(),
  // v0.66: assassination stealth. Unaware mobs skip their turn until a player
  // enters their perception radius; crouching halves that radius.
  aware: z.boolean().optional(),
  aggroRadius: z.number().int().min(1).max(12).optional(),
  aggroRadiusCrouch: z.number().int().min(1).max(12).optional(),
  // v0.5: honest ammo. `ammoReserve` is spare rounds in the inventory,
  // `ammoTotal` is the starting pool used to settle the post-battle debit.
  ammoReserve: z.number().int().min(0).optional(),
  ammoTotal: z.number().int().min(0).optional(),
  weaponCondition: ItemConditionSchema.optional(),
  armorCondition: ArmorConditionSchema.optional(),
  // v0.6: per-zone instance quality for player armor; mobs leave it unset.
  // v0.6: flat armor from a completed set, applied to every hit zone.
  setArmorFlat: z.number().int().min(0).optional(),
  setPoisonResist: z.number().int().min(0).optional(),
  // v0.9: flat dodge from a 3/4/5-piece armor set; mob attacks subtract it.
  setDodgeFlat: z.number().int().min(0).optional(),
  // v0.37-fix: perk + profession flat armor of THIS participant. The engine
  // used the host's perk bonuses for every player target, so a joined player
  // (or a PvP defender) was defended by the wrong character's perks.
  armorBonusFlat: z.number().int().min(0).optional(),
  // v0.99: flat energy/radiation resistance from the participant (tags, level, skills).
  energyResistFlat: z.number().int().min(0).optional(),
  radiationResist: z.number().int().min(0).max(100).optional(),
  // v1.70: lead armor plates protect a specific hit zone from radiation.
  radiationResistByZone: z
    .object({
      head: z.number().int().min(0).max(100),
      torso: z.number().int().min(0).max(100),
      arms: z.number().int().min(0).max(100),
      legs: z.number().int().min(0).max(100),
    })
    .optional(),
  // v0.6: equipped armor weight, used by the light/medium/heavy player atlases.
  armorClass: z.enum(['light', 'medium', 'heavy']).optional(),
  armorQuality: z
    .object({
      head: z.enum(['common', 'blue', 'yellow', 'purple']).optional(),
      torso: z.enum(['common', 'blue', 'yellow', 'purple']).optional(),
      arms: z.enum(['common', 'blue', 'yellow', 'purple']).optional(),
      legs: z.enum(['common', 'blue', 'yellow', 'purple']).optional(),
    })
    .optional(),
  // Wear counters are accumulated by the engine and applied to inventory rows
  // in sync.ts; this keeps the engine free of DB access.
  weaponShots: z.number().int().min(0).optional(),
  weaponHits: z.number().int().min(0).optional(),
  armorHits: ArmorHitsSchema.optional(),
  mobLevel: z.number().int().min(1).optional(),
  // v0.5-fix: the player's level is shown beside the token; mobs use mobLevel.
  level: z.number().int().min(1).optional(),
  mobNameKey: z.string().optional(),
  characterName: z.string().optional(),
  // v0.5: the player token uses the male or female animation atlas. Mobs leave
  // it unset; the client defaults to the male sheet.
  gender: z.enum(['male', 'female']).optional(),
  // v1.04: territorial faction id selects the faction armor sprite family.
  factionId: z.string().optional(),
  // v0.5: human mobs (bandits, faction patrols, location actors) use the player
  // sprite instead of the letter token. Animals and spore mutants leave it unset.
  isHuman: z.boolean().optional(),
  // Stage 7: elite mobs get boosted HP/damage at battle creation.
  isElite: z.boolean().optional(),
  // v0.4: golden mobs are a rare loot variant; never combined with isElite.
  isGolden: z.boolean().optional(),
  // v0.6-LAN: which side a participant fights for. Mobs default to 'enemy';
  // joined player characters may be allies or enemies.
  side: z.enum(['player', 'enemy']).optional(),
  // v0.6-LAN: sequential player turns mark each participant as done.
  turnDone: z.boolean().optional(),
  // v1.89: escape progress. Round-end turns spent inside the escape zone
  // (leftmost column); reaching ESCAPE_ROUNDS ends the battle as 'fled'.
  escapeProgress: z.number().int().min(0).optional(),
  // v0.6-LAN: set when the participant's last battle socket closes; cleared by
  // a reconnect. The host may skip this actor after a short timeout.
  disconnectedAt: z.string().optional(),
  // v0.5-fix: psi pool and per-ability cooldowns for active abilities.
  psi: z.number().int().min(0).optional(),
  psiMax: z.number().int().min(0).optional(),
  abilityCooldowns: z.record(z.string(), z.number().int().min(0)).optional(),
  pendingAbility: PendingAbilitySchema.optional(),
  // v1.67: an NPC may plan two throws or two launcher shots in one turn.
  pendingAbilities: z.array(PendingAbilitySchema).optional(),
  // Highest boss phase already announced; used once per transition.
  bossPhase: z.number().int().min(0).max(9).optional(),
  // v0.5: consecutive energy shots without a reload, used for overheat.
  energyShots: z.number().int().min(0).optional(),
  // v0.5-fix: the best loose ammo loaded into the magazine adds damage/pen.
  ammoBonus: z.number().int().min(0).optional(),
  ammoPenBonus: z.number().int().min(0).optional(),
  // v0.21: explicit ammo choice. Rounds still settle per item, so AP ammo is
  // consumed from its own packs instead of any matching-caliber pack.
  ammoChoiceId: z.string().optional(),
  ammoPoolsByItem: z.record(z.string(), z.number().int().min(0)).optional(),
  ammoChoices: z
    .array(
      z.object({
        itemId: z.string(),
        nameKey: z.string(),
        ammoType: z.string(),
        rounds: z.number().int().min(0),
        damageBonus: z.number().int().min(0).default(0),
        penBonus: z.number().int().min(0).default(0),
      }),
    )
    .optional(),
  // v0.5-fix: live ammo pools by caliber and the starting rows used to settle
  // consumption without touching loot picked up during the battle.
  ammoPools: z.record(z.string(), z.number().int().min(0)).optional(),
  ammoStart: z.array(z.object({
    inventoryId: z.number().int().positive(),
    itemId: z.string().min(1),
    rounds: z.number().int().min(0),
  })).optional(),
  // v0.5: the last enemy-turn route (start hex first) so the client can draw
  // the trail an NPC took. `moveSeq` increments once per moving turn and lets
  // the client consume the trail exactly once.
  movePath: z.array(HexCoordSchema).max(16).optional(),
  moveSeq: z.number().int().min(0).optional(),
});
export type Participant = z.infer<typeof ParticipantSchema>;

/** Pending telegraphs for a participant, including pre-v1.67 single saves. */
export function pendingAbilitiesOf(participant: Participant): PendingAbility[] {
  if (Array.isArray(participant.pendingAbilities) && participant.pendingAbilities.length > 0) {
    return participant.pendingAbilities;
  }
  return participant.pendingAbility ? [participant.pendingAbility] : [];
}

export const ObstacleSchema = z.object({
  hex: HexCoordSchema,
  type: z.enum([
    'wall', 'rock', 'tree', 'crate', 'barricade', 'small_building', 'bush',
    'holo_barrier',
  ]),
  blocksLos: z.boolean(),
  blocksMove: z.boolean(),
  blocksMelee: z.boolean(),
  // v1.70: rockets and thrown items fly over low cover (rock, crate, tree,
  // bush) but stop at walls, buildings, barricades and holographic barriers.
  blocksProjectile: z.boolean().optional(),
  image: z.string().min(1).optional(),
  // v0.16: dynamic obstacles (psi barricade) expire at the end of a round.
  // Static map obstacles leave it unset and never expire.
  ttlRounds: z.number().int().min(0).optional(),
});
export type Obstacle = z.infer<typeof ObstacleSchema>;

export const BattleMapSchema = z.object({
  width: z.number().int().min(1),
  height: z.number().int().min(1),
  obstacles: z.array(ObstacleSchema),
});
export type BattleMap = z.infer<typeof BattleMapSchema>;

export const BattleLogTypeSchema = z.enum([
  'hit', 'miss', 'crit', 'info', 'system', 'flee', 'death', 'heal',
]);
export type BattleLogType = z.infer<typeof BattleLogTypeSchema>;

// The log text is already translated — written in the client's language at the
// moment of the event so a reconnect does not require re-rendering (by design).
export const BattleLogEntrySchema = z.object({
  round: z.number().int().min(1),
  actor: z.string(), // "player" | "mob_1" | "system"
  type: BattleLogTypeSchema,
  text: z.string().min(1),
  // Structured context for effects that cannot be recovered from translated
  // text (e.g. which participant an explosion hit).
  meta: z.record(z.string(), z.unknown()).optional(),
  createdAt: z.string(),
});
export type BattleLogEntry = z.infer<typeof BattleLogEntrySchema>;

// v0.6: an optional pickup crate on a mine battlefield. It is only awarded
// when a player opens it; an unopened crate is lost with the battle.
export const BattleCrateSchema = z.object({
  id: z.string().min(1),
  hex: HexCoordSchema,
  itemId: z.string().min(1),
  qty: z.number().int().min(1),
  opened: z.boolean().default(false),
  openedBy: z.string().optional(),
});
export type BattleCrate = z.infer<typeof BattleCrateSchema>;

// v0.70: a gatherable mushroom patch on the battlefield.
export const BattleForageSchema = z.object({
  id: z.string().min(1),
  hex: HexCoordSchema,
  itemId: z.string().min(1),
  qty: z.number().int().min(1),
  gathered: z.boolean().default(false),
  gatheredBy: z.string().optional(),
});
export type BattleForage = z.infer<typeof BattleForageSchema>;

export const BattleContextSchema = z.object({
  locationId: z.string(),
  isAmbush: z.boolean(),
  cover: z.boolean(),
  timeOfDay: z.enum(['day', 'night']), // 'day' for now, v0.2
  // v0.2-C2a: set only for battles started by a dungeon room; used to link the
  // fight back to its run without a second table.
  dungeonRunId: z.number().int().min(1).optional(),
  dungeonRoom: z.number().int().min(0).optional(),
  dungeonId: z.string().optional(),
  // v0.6: mine cell depth and scaling config. Present only for mine battles.
  mine: z
    .object({
      depth: z.number().int().min(0).max(20),
      config: DungeonMineConfigSchema,
    })
    .optional(),
  // v0.6: enlistment-office operation. `missionId` also disables skill growth.
  missionRunId: z.number().int().min(1).optional(),
  missionRoom: z.number().int().min(0).optional(),
  missionId: z.string().optional(),
  // v0.54: a mission room can be split into waves; clearing wave N extends the
  // battlefield to the right and spawns wave N+1. `missionWave` is 0-based.
  missionWave: z.number().int().min(0).optional(),
  missionWaveTotal: z.number().int().min(1).optional(),
  // v0.55: operation objective. Missing = eliminate (all waves).
  missionObjective: z.enum(['eliminate', 'assassinate', 'survive']).optional(),
  missionObjectiveTarget: z.string().optional(),
  missionObjectiveRounds: z.number().int().min(1).optional(),
  // v0.66: assassinate operations start with unaware enemies and visible aggro
  // radii; the player may sneak to the target instead of clearing the field.
  missionScaleDelta: z.number().int().min(0).optional(),
  missionStealth: z.boolean().optional(),
  // v0.6 economy: a won caravan battle pays the carried item once.
  caravanId: z.number().int().min(1).optional(),
  // v0.63: procedural expedition. The run owns progress and the completion
  // payout; the battle only carries the room index and the reward snapshot.
  expeditionRunId: z.number().int().min(1).optional(),
  expeditionRoom: z.number().int().min(0).optional(),
  expeditionRooms: z.number().int().min(1).optional(),
  expeditionReward: z.number().int().min(0).optional(),
  expeditionModifiers: z.array(z.string()).optional(),
  // v0.11: a fixed world blockade; victory clears its global intel.
  blockadeId: z.string().optional(),
  // v0.5: faction rep is settled only after a won patrol/actor fight.
  factionVictimId: z.string().optional(),
  // v0.35: road patrols scale to the location band; the engine and the loot
  // sync resolve the patrol mobs at this level.
  patrolLevel: z.number().int().min(1).max(22).optional(),
  // v0.72: arrival in a hostile faction city. The city/faction ids let the
  // client and logs explain why guards and locals attacked.
  hostileCityId: z.string().optional(),
  hostileCityFactionId: z.string().optional(),
  // v0.95: a mass-fight travel encounter (owner patrol or larger bandit pack).
  massFight: z
    .object({
      kind: z.enum(['territory_owners', 'bandits_monsters']),
      factionId: z.string().optional(),
      count: z.number().int().min(1).optional(),
    })
    .optional(),
  // v0.89: a city crime battle (corsair actor or city patrol). Victory
  // reduces crime, raises prosperity and credits the player contribution.
  crimeCityId: z.string().optional(),
  // v0.48: local garrison assault. The battle stores the aggregate strength so
  // the same squad can be rebuilt on every action and on sync.
  garrisonLocationId: z.string().optional(),
  garrisonControllerId: z.string().optional(),
  garrisonStrength: z.number().int().min(1).optional(),
  // v1.72: city siege. The city's whole population defends it in a chain of
  // rooms, so the battle stores the run/room instead of a single garrison
  // squad. Older garrison battles keep working without these fields.
  siegeRunId: z.number().int().min(1).optional(),
  siegeRoom: z.number().int().min(0).optional(),
  siegeRooms: z.number().int().min(1).optional(),
  // v0.6-LAN: owner of the battle row and the shared mode. Older saves omit
  // both; single-player code treats the first player as the host.
  hostCharacterId: z.number().int().positive().optional(),
  mode: z.enum(['solo', 'coop', 'pvp']).optional(),
  // v0.6-LAN: latest AI game-master directive that applies to this battle.
  gmEvent: z
    .object({
      id: z.string(),
      nameKey: z.string(),
      descriptionKey: z.string(),
      tone: z.string(),
      pickedAt: z.string(),
    })
    .optional(),
});
export type BattleContext = z.infer<typeof BattleContextSchema>;

export const BattleStatusSchema = z.enum(['active', 'victory', 'defeat', 'fled']);
export type BattleStatus = z.infer<typeof BattleStatusSchema>;

export const HealLimitSchema = z.object({
  current: z.number().int().min(0),
  max: z.number().int().min(0),
  regenPerRound: z.number().int().min(0),
});
export type HealLimit = z.infer<typeof HealLimitSchema>;

export const BattleStateSchema = z.object({
  id: z.string().uuid(),
  round: z.number().int().min(1),
  status: BattleStatusSchema,
  phase: z.enum(['player_turn', 'enemy_turn', 'finished']),
  map: BattleMapSchema,
  participants: z.array(ParticipantSchema).min(2),
  // Smoke/fire clouds anchored to hexes; absent in pre-v0.5-fix saves.
  areas: z.array(AreaEffectSchema).optional(),
  // v0.6: mine pickup crates. Optional so old saves stay valid.
  crates: z.array(BattleCrateSchema).max(2).optional(),
  // v0.70: mushroom patches the player can gather during the fight.
  forageables: z.array(BattleForageSchema).max(4).optional(),
  turnOrder: z.array(z.string()),
  currentActorId: z.string(),
  log: z.array(BattleLogEntrySchema), // append-only; stored in a separate table
  context: BattleContextSchema,
  // Resolved AP costs for the client toolbar; old saved states omit it and the
  // client falls back to its previous defaults.
  apCosts: ApCostsSchema.optional(),
  healLimit: HealLimitSchema,
  result: z.enum(['victory', 'defeat', 'fled']).optional(),
  // v0.96: PvP-only 60-second round deadline (ISO). Missing in solo/coop.
  roundDeadlineAt: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type BattleState = z.infer<typeof BattleStateSchema>;


/** Player-controlled side for a participant; mobs are enemies by default. */
export function sideOf(participant: Participant): 'player' | 'enemy' {
  return participant.side ?? (participant.kind === 'player' ? 'player' : 'enemy');
}
