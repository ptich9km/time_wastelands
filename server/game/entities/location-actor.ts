// v0.5: generated location actors ("stub players"). They are seeded once per
// character with a deterministic PRNG, live in every location and can be
// attacked; a random one may ambush the player on arrival.

import type Database from 'better-sqlite3';
import type { Location, WorldFile } from '../../schemas/world';
import { npcEndForLevel, npcHpBonus } from './npc-stats';
import {
  MOB_LAUNCHER_MIN_LEVEL,
  deriveMobMunitions,
  isLauncherItem,
} from '../battle/mob-munitions';
import type { Mob } from '../../schemas/mobs';
import type { Item } from '../../schemas/items';
import type { Character } from './character';
import { activeCharacterId } from '../../db/context';
import { getLocationStrategy } from '../../db/strategy-repo';
import { FACTIONS, getFaction, type FactionDef } from './faction';

export const ACTOR_NAME_KEYS = Array.from(
  { length: 20 },
  (_, index) => `actor.name.${index + 1}`,
);

// v0.6: the cast is intentionally large and mixed. Every location gets 1-10
// people, of which 1-3 are faction members; the rest are neutral locals or
// corsairs. A dead actor respawns after a random delay with a fresh identity.
export const ACTOR_COUNT_MIN = 1;
export const ACTOR_COUNT_MAX = 10;

// v1.99.8: chance that a dead humanoid NPC drops the weapon it carried. This
// mirrors the player death rule (armor never drops, weapon 10%), applied to
// both actor stubs (actorToMob) and world agents (agents.ts agentToMob).
export const NPC_WEAPON_DROP_CHANCE = 0.1;

export interface ActorCountConfig {
  /** 0 = use countMin/countMax per location; > 0 = total across locations. */
  total: number;
  countMin: number;
  countMax: number;
  /** Delete and regenerate an existing cast when the config changed. */
  reseed?: boolean;
}
export const ACTOR_FACTION_MIN = 1;
export const ACTOR_FACTION_MAX = 3;
export const ACTOR_RESPAWN_MIN_MINUTES = 10;
export const ACTOR_RESPAWN_MAX_MINUTES = 30;
// Simulated progression: living actors gain XP on a lazy minute tick, matching
// the world-agent level cap and threshold curve.
export const ACTOR_LEVEL_CAP = 22;
export const ACTOR_TICK_MS = 60_000;
export const ACTOR_XP_PER_LEVEL = 250;

export type ActorArchetype = 'neutral' | 'faction' | 'corsair';

export interface ActorEquipment {
  weaponId: string | null;
  armor: {
    head: string | null;
    torso: string | null;
    arms: string | null;
    legs: string | null;
  };
}

export interface LocationActor {
  id: number;
  characterId: number;
  locationId: string;
  nameKey: string;
  factionId: string;
  archetype: ActorArchetype;
  profession: string | null;
  level: number;
  xp: number;
  hp: number;
  hpMax: number;
  weaponId: string | null;
  equipment: ActorEquipment;
  status: 'alive' | 'dead';
  respawnAt: string | null;
}

interface ActorRow {
  id: number;
  character_id: number;
  location_id: string;
  name_key: string;
  faction_id: string;
  archetype: string | null;
  profession: string | null;
  level: number;
  xp: number;
  hp: number;
  hp_max: number;
  weapon_id: string | null;
  equipment_json: string | null;
  status: 'alive' | 'dead';
  respawn_at: string | null;
}

function parseEquipment(raw: string | null, weaponId: string | null): ActorEquipment {
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<ActorEquipment>;
      return {
        weaponId: parsed.weaponId ?? weaponId,
        armor: {
          head: parsed.armor?.head ?? null,
          torso: parsed.armor?.torso ?? null,
          arms: parsed.armor?.arms ?? null,
          legs: parsed.armor?.legs ?? null,
        },
      };
    } catch {
      // Fall through to the legacy weapon-only shape.
    }
  }
  return { weaponId, armor: { head: null, torso: null, arms: null, legs: null } };
}

function normalizeArchetype(value: string | null, factionId: string): ActorArchetype {
  if (value === 'faction' || value === 'neutral' || value === 'corsair') return value;
  return factionId === 'neutral' ? 'neutral' : 'faction';
}

/** v0.44: gear generated before the requirements-level gate was applied. */
function equipmentFitsActor(
  equipment: ActorEquipment,
  level: number,
  items: Item[],
): boolean {
  const ids = [
    equipment.weaponId,
    equipment.armor.head,
    equipment.armor.torso,
    equipment.armor.arms,
    equipment.armor.legs,
  ].filter((id): id is string => Boolean(id));
  for (const id of ids) {
    const item = items.find((entry) => entry.id === id);
    if (!item) return false;
    if ((item.requirements.level ?? 1) > level) return false;
  }
  return true;
}

function toActor(row: ActorRow): LocationActor {
  const equipment = parseEquipment(row.equipment_json, row.weapon_id);
  return {
    id: row.id,
    characterId: row.character_id,
    locationId: row.location_id,
    nameKey: row.name_key,
    factionId: row.faction_id,
    archetype: normalizeArchetype(row.archetype, row.faction_id),
    profession: row.profession ?? null,
    level: row.level,
    xp: row.xp ?? 0,
    hp: row.hp,
    hpMax: row.hp_max,
    weaponId: equipment.weaponId,
    equipment,
    status: row.status,
    respawnAt: row.respawn_at ?? null,
  };
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Mulberry32: deterministic, so tests never consume the global Math.random. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function metaGet(db: Database.Database, key: string): string | null {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

function metaSet(db: Database.Database, key: string, value: string): void {
  db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').run(key, value);
}

function countForType(
  _type: string,
  rng: () => number,
  config?: ActorCountConfig,
): number {
  const min = config?.countMin ?? ACTOR_COUNT_MIN;
  const max = config?.countMax ?? ACTOR_COUNT_MAX;
  return min + Math.floor(rng() * (max - min + 1));
}

function pickFaction(rng: () => number, index: number): FactionDef {
  if (index === 0) return FACTIONS[Math.floor(rng() * FACTIONS.length)];
  const start = Math.floor(rng() * FACTIONS.length);
  return FACTIONS[(start + index) % FACTIONS.length];
}

function pickProfession(rng: () => number, archetype: ActorArchetype): string {
  if (archetype === 'corsair') {
    return rng() < 0.7 ? 'mercenary' : 'scavenger';
  }
  if (archetype === 'faction') {
    const roll = rng();
    if (roll < 0.5) return 'mercenary';
    if (roll < 0.75) return 'stalker';
    if (roll < 0.9) return 'medic';
    return 'engineer';
  }
  const roll = rng();
  if (roll < 0.35) return 'scavenger';
  if (roll < 0.6) return 'trader';
  if (roll < 0.8) return 'stalker';
  return 'mercenary';
}

function pickActorEquipment(
  rng: () => number,
  factionId: string,
  level: number,
  items: Item[],
): ActorEquipment {
  // v0.5-fix: a level-1 scavenger cannot carry a 12k-tag rifle. The price cap
  // keeps the guaranteed loot roughly proportional to the actor's level.
  const priceCap = 200 + level * 200;
  // v0.28 separates `item.level` (tier) from `requirements.level` (the
  // character level gate). An actor must satisfy both, otherwise a level-4
  // NPC could wear tier-4 gear gated to level 10+.
  const fitsActor = (item: Item): boolean =>
    item.price <= priceCap &&
    ((item as { level?: number }).level ?? 1) <= level &&
    (item.requirements.level ?? 1) <= level;
  const affordableWeapons = items.filter(
    (item) => item.type === 'weapon' && fitsActor(item),
  );
  const factionWeapons = factionId === 'neutral'
    ? []
    : affordableWeapons.filter((item) => item.tags.includes(`faction:${factionId}`));
  const weaponPool = factionWeapons.length > 0 ? factionWeapons : affordableWeapons;
  const fallback = items.find(
    (item) => item.type === 'weapon' && fitsActor(item),
  );
  const actorStr = 5 + Math.floor(level / 2);
  const launcherPool = affordableWeapons.filter(
    (item) =>
      isLauncherItem(item) &&
      (item.requirements.str ?? 0) <= actorStr &&
      (factionId === 'neutral' || item.tags.includes(`faction:${factionId}`)),
  );
  const useLauncher =
    level >= MOB_LAUNCHER_MIN_LEVEL &&
    launcherPool.length > 0 &&
    rng() < (level >= 14 ? 0.3 : 0.18);
  const weapon = useLauncher
    ? launcherPool[Math.floor(rng() * launcherPool.length)]
    : weaponPool.length > 0
      ? weaponPool[Math.floor(rng() * weaponPool.length)]
      : fallback;
  const armor = { head: null, torso: null, arms: null, legs: null } as ActorEquipment['armor'];
  const used = new Set<string>();
  // v0.6: stubs are people, not mannequins. Torso armour is guaranteed when
  // anything affordable exists; the other zones are high-chance, level-capped.
  for (const zone of ['head', 'torso', 'arms', 'legs'] as const) {
    const candidates = items.filter(
      (item) =>
        item.type === 'armor' &&
        fitsActor(item) &&
        (item.armor?.[zone] ?? 0) > 0 &&
        !used.has(item.id),
    );
    const chance = zone === 'torso' ? 0.95 : zone === 'legs' ? 0.85 : 0.7;
    if (candidates.length > 0 && rng() < chance) {
      const chosen = candidates[Math.floor(rng() * candidates.length)];
      armor[zone] = chosen.id;
      used.add(chosen.id);
    }
  }
  if (!armor.torso) {
    const torso = items.find(
      (item) =>
        item.type === 'armor' &&
        fitsActor(item) &&
        (item.armor?.torso ?? 0) > 0 &&
        !used.has(item.id),
    );
    if (torso) armor.torso = torso.id;
  }
  return { weaponId: weapon?.id ?? null, armor };
}

function makeActorData(
  rng: () => number,
  location: Location,
  items: Item[],
  archetype: ActorArchetype,
  factionId: string,
): {
  nameKey: string;
  factionId: string;
  archetype: ActorArchetype;
  profession: string;
  level: number;
  hp: number;
  hpMax: number;
  weaponId: string | null;
  equipment: ActorEquipment;
} {
  const [minLevel, maxLevel] = location.levelRange;
  const level = minLevel + Math.floor(rng() * Math.max(1, maxLevel - minLevel + 1));
  const hpMax = 40 + level * 12;
  const nameKey = ACTOR_NAME_KEYS[Math.floor(rng() * ACTOR_NAME_KEYS.length)];
  const equipment = pickActorEquipment(rng, factionId, level, items);
  const faction = factionId === 'neutral' ? null : getFaction(factionId);
  return {
    nameKey,
    factionId,
    archetype,
    profession: pickProfession(rng, archetype),
    level,
    hp: hpMax,
    hpMax,
    weaponId:
      equipment.weaponId ??
      (faction?.kind === 'territorial' ? faction.defaultWeaponId : null) ?? null,
    equipment,
  };
}

/**
 * v0.47: local materialization of the strategic controller. A captured
 * location must show at least one living representative of the new faction;
 * neutral/corsair locals are converted first, then any other non-controller.
 */
export function materializeLocationControl(
  db: Database.Database,
  world: WorldFile,
  locationId: string,
  items: Item[] = [],
): void {
  const strategy = getLocationStrategy(db, locationId);
  const controllerId = strategy?.controllerId ?? null;
  if (!controllerId) return;
  const location = world.locations.find((entry) => entry.id === locationId);
  if (!location) return;
  const characterId = activeCharacterId(db);
  const rows = db
    .prepare(
      `SELECT id, faction_id, archetype, level, name_key
       FROM location_actors
       WHERE character_id = ? AND location_id = ? AND status = 'alive'
       ORDER BY id`,
    )
    .all(characterId, locationId) as Array<{
    id: number;
    faction_id: string;
    archetype: string | null;
    level: number;
    name_key: string;
  }>;
  if (rows.length === 0) return;
  if (rows.some((row) => row.faction_id === controllerId)) return;
  const candidate =
    rows.find((row) => row.faction_id === 'neutral' || row.archetype === 'corsair') ??
    rows.find((row) => row.faction_id !== controllerId);
  if (!candidate) return;
  const rng = seededRandom(hashString(`materialize:${candidate.id}:${controllerId}`));
  const equipment = pickActorEquipment(rng, controllerId, candidate.level, items);
  db.prepare(
    `UPDATE location_actors
       SET faction_id = ?, archetype = 'faction', profession = ?,
           weapon_id = ?, equipment_json = ?
     WHERE id = ?`,
  ).run(
    controllerId,
    pickProfession(rng, 'faction'),
    equipment.weaponId,
    items.length > 0 ? JSON.stringify(equipment) : null,
    candidate.id,
  );
}

/** Revives actors whose random respawn timer has elapsed with a fresh identity. */export function refreshLocationActors(
  db: Database.Database,
  world: WorldFile,
  items: Item[] = [],
  random: () => number = Math.random,
): void {
  const characterId = activeCharacterId(db);
  const due = db
    .prepare(
      `SELECT * FROM location_actors
       WHERE character_id = ? AND status = 'dead'
         AND respawn_at IS NOT NULL AND respawn_at <= datetime('now')`,
    )
    .all(characterId) as ActorRow[];
  if (due.length === 0) return;
  const update = db.prepare(
    `UPDATE location_actors
       SET name_key = ?, faction_id = ?, archetype = ?, profession = ?,
           level = ?, xp = 0, hp = ?, hp_max = ?, weapon_id = ?, equipment_json = ?,
           status = 'alive', respawn_at = NULL
     WHERE id = ?`,
  );
  const countFaction = db.prepare(
    `SELECT COUNT(*) AS c FROM location_actors
     WHERE character_id = ? AND location_id = ? AND status = 'alive'
       AND faction_id <> 'neutral'`,
  );
  const run = db.transaction(() => {
    for (const row of due) {
      const location = world.locations.find((entry) => entry.id === row.location_id);
      if (!location) continue;
      const factionAlive = (
        countFaction.get(characterId, row.location_id) as { c: number }
      ).c;
      const roll = random();
      const archetype: ActorArchetype =
        factionAlive === 0 || (factionAlive < ACTOR_FACTION_MAX && roll < 0.35)
          ? 'faction'
          : roll < 0.55
            ? 'corsair'
            : 'neutral';
      const factionId = archetype === 'faction'
        ? pickFaction(random, 0).id
        : 'neutral';
      const actor = makeActorData(random, location, items, archetype, factionId);
      update.run(
        actor.nameKey,
        actor.factionId,
        actor.archetype,
        actor.profession,
        actor.level,
        actor.hp,
        actor.hpMax,
        actor.weaponId,
        items.length > 0 ? JSON.stringify(actor.equipment) : null,
        row.id,
      );
    }
  });
  run();
}

/**
 * Lazy simulated progression for location actors: once per minute every living
 * actor of the active character gains XP and may level up. Level-ups refresh
 * HP and, when item data is available, re-roll level-appropriate gear.
 * Returns the number of actors that gained at least one level.
 */
export function progressLocationActors(
  db: Database.Database,
  items: Item[] = [],
  now = Date.now(),
  random?: () => number,
): number {
  const characterId = activeCharacterId(db);
  if (!characterId) return 0;
  const tickKey = `location_actors_tick_at:${characterId}`;
  const stored = metaGet(db, tickKey);
  const last = stored === null ? NaN : Number(stored);
  if (!stored || !Number.isFinite(last)) {
    metaSet(db, tickKey, String(now));
    return 0;
  }
  if (now <= last || now - last < ACTOR_TICK_MS) return 0;
  metaSet(db, tickKey, String(now));

  const rows = db
    .prepare(
      `SELECT * FROM location_actors
       WHERE character_id = ? AND status = 'alive'
       ORDER BY id`,
    )
    .all(characterId) as ActorRow[];
  if (rows.length === 0) return 0;

  const update = db.prepare(
    `UPDATE location_actors
       SET level = ?, xp = ?, hp = ?, hp_max = ?, weapon_id = ?, equipment_json = ?
     WHERE id = ?`,
  );
  let leveledActors = 0;
  const run = db.transaction(() => {
    for (const row of rows) {
      const gainRng =
        random ??
        seededRandom(hashString(`actor-xp:${characterId}:${now}:${row.id}:${row.name_key}`));
      const gained = 25 + row.level * 10 + Math.floor(gainRng() * 21);
      let xp = (row.xp ?? 0) + gained;
      let level = row.level;
      let leveled = false;
      while (level < ACTOR_LEVEL_CAP) {
        const threshold = ACTOR_XP_PER_LEVEL * level;
        if (xp < threshold) break;
        xp -= threshold;
        level += 1;
        leveled = true;
      }
      if (leveled) leveledActors += 1;
      if (level >= ACTOR_LEVEL_CAP) xp = 0;

      let hp = row.hp;
      let hpMax = row.hp_max;
      let weaponId = row.weapon_id;
      let equipmentJson = row.equipment_json;
      if (leveled) {
        hpMax = 40 + level * 12;
        hp = hpMax;
        if (items.length > 0) {
          const gearRng = seededRandom(
            hashString(`actor-levelup:${row.id}:${level}:${row.name_key}`),
          );
          const equipment = pickActorEquipment(
            gearRng,
            row.faction_id,
            level,
            items,
          );
          const faction = row.faction_id === 'neutral' ? null : getFaction(row.faction_id);
          weaponId =
            equipment.weaponId ??
            (faction?.kind === 'territorial' ? faction.defaultWeaponId : null) ??
            null;
          equipmentJson = JSON.stringify(equipment);
        }
      }
      update.run(level, xp, hp, hpMax, weaponId, equipmentJson, row.id);
    }
  });
  run();
  return leveledActors;
}

/** Creates the actor cast for this character once; later calls are no-ops. */
export function ensureLocationActors(
  db: Database.Database,
  world: WorldFile,
  character: Character,
  items: Item[] = [],
  random: () => number = Math.random,
  actorConfig?: ActorCountConfig,
): void {
  const characterId = activeCharacterId(db);
  refreshLocationActors(db, world, items, random);
  const seedKey = `actors_seed:${characterId}`;
  const seedSignature = actorConfig
    ? `${actorConfig.total}:${actorConfig.countMin}:${actorConfig.countMax}`
    : '';
  const storedSeed = db
    .prepare('SELECT value FROM meta WHERE key = ?')
    .get(seedKey) as { value: string } | undefined;
  const existing = db
    .prepare('SELECT COUNT(*) AS count FROM location_actors WHERE character_id = ?')
    .get(characterId) as { count: number };

  // The cast is normally immutable. A load-test preset can opt into one
  // regeneration when its signature changes; default config changes nothing.
  if (
    existing.count > 0
    && actorConfig?.reseed
    && storedSeed?.value !== seedSignature
  ) {
    db.prepare('DELETE FROM location_actors WHERE character_id = ?').run(characterId);
    existing.count = 0;
  }

  if (existing.count > 0) {
    // Old saves predate the random gear/archetype columns and the respawn
    // timer: fill them once, without changing the seeded cast.
    db.prepare(
      `UPDATE location_actors
         SET archetype = 'faction'
       WHERE character_id = ? AND faction_id <> 'neutral' AND archetype = 'neutral'`,
    ).run(characterId);
    db.prepare(
      `UPDATE location_actors
         SET profession = CASE WHEN faction_id = 'neutral' THEN 'scavenger' ELSE 'mercenary' END
       WHERE character_id = ? AND profession IS NULL`,
    ).run(characterId);
    db.prepare(
      `UPDATE location_actors
         SET respawn_at = datetime('now', '+15 minutes')
       WHERE character_id = ? AND status = 'dead' AND respawn_at IS NULL`,
    ).run(characterId);
    if (items.length > 0) {
      const rows = db
        .prepare(
          `SELECT id, name_key, faction_id, level FROM location_actors
           WHERE character_id = ? AND equipment_json IS NULL`,
        )
        .all(characterId) as Array<{
          id: number;
          name_key: string;
          faction_id: string;
          level: number;
        }>;
      const update = db.prepare(
        'UPDATE location_actors SET weapon_id = ?, equipment_json = ? WHERE id = ?',
      );
      const run = db.transaction(() => {
        for (const row of rows) {
          const rng = seededRandom(hashString(`actor:${row.id}:${row.name_key}`));
          const equipment = pickActorEquipment(rng, row.faction_id, row.level, items);
          update.run(equipment.weaponId, JSON.stringify(equipment), row.id);
        }
      });
      run();
    }
    // v0.44: repair cast gear generated with the tier-only filter. One-time,
    // deterministic per actor, and only for pieces above the actor's level.
    const gearFlagKey = `actor_gear_req_v044:${characterId}`;
    const gearFixed = db
      .prepare('SELECT value FROM meta WHERE key = ?')
      .get(gearFlagKey) as { value: string } | undefined;
    if (items.length > 0 && !gearFixed) {
      const rows = db
        .prepare(
          `SELECT id, name_key, faction_id, level, weapon_id, equipment_json
           FROM location_actors WHERE character_id = ?`,
        )
        .all(characterId) as Array<{
          id: number;
          name_key: string;
          faction_id: string;
          level: number;
          weapon_id: string | null;
          equipment_json: string | null;
        }>;
      const update = db.prepare(
        'UPDATE location_actors SET weapon_id = ?, equipment_json = ? WHERE id = ?',
      );
      const run = db.transaction(() => {
        for (const row of rows) {
          const current = parseEquipment(row.equipment_json, row.weapon_id);
          if (equipmentFitsActor(current, row.level, items)) continue;
          const rng = seededRandom(hashString(`actor-gear:${row.id}:${row.name_key}`));
          const equipment = pickActorEquipment(rng, row.faction_id, row.level, items);
          update.run(equipment.weaponId, JSON.stringify(equipment), row.id);
        }
        db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)')
          .run(gearFlagKey, '1');
      });
      run();
    }
    refreshLocationActors(db, world, items, random);
    progressLocationActors(db, items);
    return;
  }

  const insert = db.prepare(
    `INSERT INTO location_actors
       (character_id, location_id, name_key, faction_id, archetype, profession,
        level, hp, hp_max, weapon_id, equipment_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  const seed = hashString(`actors:${characterId}:${character.name}`);
  const rng = seededRandom(seed);
  const total = actorConfig?.total ?? 0;
  const perLocation = new Map<string, number>();
  if (total > 0 && world.locations.length > 0) {
    const base = Math.floor(total / world.locations.length);
    const remainder = total % world.locations.length;
    world.locations.forEach((location, index) => {
      perLocation.set(location.id, base + (index < remainder ? 1 : 0));
    });
  }
  const run = db.transaction(() => {
    for (const location of world.locations) {
      const count = total > 0
        ? perLocation.get(location.id) ?? 0
        : countForType(location.type, rng, actorConfig);
      // 1-3 faction members per location, the rest are neutral locals. When
      // the cast has at least two people, one slot is always left for a local.
      // A quarter of the neutral pool becomes corsairs (ambush specialists).
      const factionRoll =
        ACTOR_FACTION_MIN + Math.floor(rng() * (ACTOR_FACTION_MAX - ACTOR_FACTION_MIN + 1));
      const factionCount = Math.min(
        count,
        Math.max(ACTOR_FACTION_MIN, Math.min(factionRoll, count - 1)),
      );
      for (let index = 0; index < count; index += 1) {
        let archetype: ActorArchetype;
        let factionId: string;
        if (index < factionCount) {
          archetype = 'faction';
          factionId = pickFaction(rng, index).id;
        } else if (rng() < 0.25) {
          archetype = 'corsair';
          factionId = 'neutral';
        } else {
          archetype = 'neutral';
          factionId = 'neutral';
        }
        const actor = makeActorData(rng, location, items, archetype, factionId);
        insert.run(
          characterId,
          location.id,
          actor.nameKey,
          actor.factionId,
          actor.archetype,
          actor.profession,
          actor.level,
          actor.hp,
          actor.hpMax,
          actor.weaponId,
          items.length > 0 ? JSON.stringify(actor.equipment) : null,
        );
      }
    }
  });
  run();

  if (actorConfig) {
    db.prepare(
      `INSERT INTO meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    ).run(seedKey, seedSignature);
  }
  progressLocationActors(db, items);
}

export function getLocationActors(
  db: Database.Database,
  locationId: string,
): LocationActor[] {
  const rows = db
    .prepare(
      `SELECT * FROM location_actors
       WHERE character_id = ? AND location_id = ? AND status = 'alive'
       ORDER BY id`,
    )
    .all(activeCharacterId(db), locationId) as ActorRow[];
  return rows.map(toActor);
}

export function getActor(db: Database.Database, actorId: number): LocationActor | null {
  const row = db
    .prepare('SELECT * FROM location_actors WHERE character_id = ? AND id = ?')
    .get(activeCharacterId(db), actorId) as ActorRow | undefined;
  return row ? toActor(row) : null;
}

export function getAllActorRows(db: Database.Database): LocationActor[] {
  const rows = db
    .prepare('SELECT * FROM location_actors WHERE character_id = ? ORDER BY id')
    .all(activeCharacterId(db)) as ActorRow[];
  return rows.map(toActor);
}

export function actorToMob(actor: LocationActor, items: Item[] = []): Mob {
  const faction = getFaction(actor.factionId);
  const level = Math.max(1, actor.level);
  const weapon = actor.equipment.weaponId
    ? items.find(
        (item) => item.type === 'weapon' && item.id === actor.equipment.weaponId,
      )
    : undefined;
  const weaponDamage = weapon && weapon.type === 'weapon'
    ? weapon.damage
    : { min: 6 + level * 2, max: 10 + level * 3 };
  const weaponRange = weapon && weapon.type === 'weapon' ? weapon.range : 6;
  const weaponPen = weapon && weapon.type === 'weapon'
    ? weapon.pen
    : Math.min(60, 10 + level * 2);
  const ammoId =
    weapon && weapon.type === 'weapon' && weapon.ammoType
      ? `ammo_${weapon.ammoType}`
      : 'ammo_light';
  // v0.6: stubs are equipped like people, not walking weapon racks. Ammo and
  // medkits scale with their level and are part of the guaranteed loot.
  const ammoQty = 1 + Math.floor(level / 5);
  const medkitQty = 1 + Math.floor(level / 7);
  const launcher = isLauncherItem(weapon);
  const munitions = deriveMobMunitions({
    level,
    tags: ['human', 'faction_npc', 'stub', `archetype:${actor.archetype}`],
    weapon,
  });
  const lootEntries = [
    { itemId: 'army_tag', weight: 1, qty: [1, 2] as [number, number] },
    // v1.99.8: NPC death drops mirror the player death rule — armor never
    // drops, the carried weapon drops with NPC_WEAPON_DROP_CHANCE, and the
    // "backpack" (ammo, medkits, tags) always drops in full.
    ...(weapon
      ? [{
          itemId: weapon.id,
          weight: 1,
          qty: [1, 1] as [number, number],
          chance: NPC_WEAPON_DROP_CHANCE,
        }]
      : []),
    ...(launcher
      ? []
      : [{ itemId: ammoId, weight: 1, qty: [ammoQty, ammoQty] as [number, number] }]),
    { itemId: 'medkit', weight: 1, qty: [medkitQty, medkitQty] as [number, number] },
    // v1.99.8: a human bag carries some junk alongside the supplies.
    { itemId: 'rag_bundle', weight: 1, qty: [1, 2] as [number, number], chance: 0.35 },
  ];
  const role = actor.archetype === 'corsair' ? 'fragile' : 'normal';
  const end = npcEndForLevel(level, role);
  return {
    id: `actor_${actor.id}`,
    nameKey: actor.nameKey,
    descriptionKey: faction?.nameKey ?? 'ui.faction.neutral',
    level,
    hp: actor.hp,
    hpBonus: npcHpBonus(actor.hp, end),
    // v0.5-fix: armour is no longer folded into HP; the engine sees the real
    // pieces and applies zone absorption/penetration.
    ai: 'skirmisher',
    abilities: [],
    ...(munitions ? { munitions } : {}),
    equipment: {
      weaponId: actor.equipment.weaponId,
      armor: {
        head: actor.equipment.armor.head,
        torso: actor.equipment.armor.torso,
        arms: actor.equipment.armor.arms,
        legs: actor.equipment.armor.legs,
      },
    },
    stats: {
      str: 5 + Math.floor(level / 2),
      agi: 4 + Math.floor(level / 2),
      int: 3 + Math.floor(level / 3),
      end,
      per: 4 + Math.floor(level / 2),
      intel: 2 + Math.floor(level / 3),
    },
    attack: {
      min: weaponDamage.min,
      max: weaponDamage.max,
      pen: weaponPen,
      range: weaponRange,
      burst: weapon && weapon.type === 'weapon' ? Math.max(1, weapon.burst ?? 1) : 1,
    },
    moveAp: 4,
    attackAp: 10,
    xp: 0,
    loot: {
      guaranteed: lootEntries,
      rare: [],
    },
    spawnLevelRange: [1, 50],
    tags: [
      'human',
      'faction_npc',
      'stub',
      ...(faction ? [`faction:${actor.factionId}`] : ['neutral']),
      `archetype:${actor.archetype}`,
    ],
  };
}

/** Every actor mob, dead included: sync needs the definitions after a fight. */
export function getActorMobs(db: Database.Database, items: Item[] = []): Mob[] {
  return getAllActorRows(db).map((actor) => actorToMob(actor, items));
}

export function markActorsDeadForBattle(
  db: Database.Database,
  status: string,
  participantRefs: string[],
  random: () => number = Math.random,
): void {
  if (status !== 'victory') return;
  const ids = participantRefs
    .filter((refId) => refId.startsWith('actor_'))
    .map((refId) => Number(refId.slice('actor_'.length)))
    .filter((id) => Number.isInteger(id) && id > 0);
  if (ids.length === 0) return;
  const update = db.prepare(
    `UPDATE location_actors
       SET status = 'dead', respawn_at = datetime('now', ?)
     WHERE character_id = ? AND id = ?`,
  );
  const span = ACTOR_RESPAWN_MAX_MINUTES - ACTOR_RESPAWN_MIN_MINUTES + 1;
  for (const id of ids) {
    const minutes = ACTOR_RESPAWN_MIN_MINUTES + Math.floor(random() * span);
    update.run(`+${minutes} minutes`, activeCharacterId(db), id);
  }
}

/**
 * v0.6 smart behaviour: attacking a faction member may pull 1-2 same-faction
 * actors from the same location into the fight. Neutrals never call for help.
 */
/**
 * v1.81: same-faction neighbours an actor could bring into a fight. A neutral
 * loner has nobody: that is exactly the case the ambush level rule rejects.
 */
export function actorMates(db: Database.Database, actor: LocationActor): LocationActor[] {
  if (actor.factionId === 'neutral') return [];
  return getLocationActors(db, actor.locationId)
    .filter((entry) => entry.id !== actor.id && entry.factionId === actor.factionId);
}

export function rollActorHelpers(
  db: Database.Database,
  actor: LocationActor,
  rng: () => number = Math.random,
): LocationActor[] {
  const mates = actorMates(db, actor);
  if (mates.length === 0) return [];
  const helpers: LocationActor[] = [];
  if (rng() < 0.55) {
    const helper = mates[Math.floor(rng() * mates.length)];
    if (helper) helpers.push(helper);
  }
  if (helpers.length === 1 && mates.length > 1 && rng() < 0.25) {
    const remaining = mates.filter((entry) => entry.id !== helpers[0].id);
    const helper = remaining[Math.floor(rng() * remaining.length)];
    if (helper) helpers.push(helper);
  }
  return helpers;
}

/** Resource-rich locations where corsairs like to set ambushes. */
export function isFarmLocation(location: Pick<Location, 'type' | 'dangerLevel'>): boolean {
  return (
    location.dangerLevel >= 30 ||
    location.type === 'mine' ||
    location.type === 'ruins'
  );
}

export function rollActorAmbush(
  db: Database.Database,
  location: Pick<Location, 'id' | 'type' | 'dangerLevel'>,
  rng: () => number = Math.random,
  chanceMultiplier = 1,
  characterLevel?: number,
): LocationActor | null {
  const actors = getLocationActors(db, location.id);
  if (actors.length === 0) return null;
  // v1.81: the v1.72 bot rule, mirrored for location actors. A weaker ambusher
  // only jumps a stronger player when it can actually bring a squad; without
  // this, a level-4 corsair was as willing to attack a level-7 character as a
  // level-9 one. `characterLevel` stays optional so old call sites keep the old
  // behaviour, exactly like rollAgentAmbush.
  const eligible = actors.filter(
    (actor) =>
      characterLevel === undefined ||
      actor.level >= characterLevel ||
      actorMates(db, actor).length > 0,
  );
  if (eligible.length === 0) return null;
  const farm = isFarmLocation(location);
  const weighted: LocationActor[] = [];
  for (const actor of eligible) {
    const weight =
      actor.archetype === 'corsair'
        ? farm ? 8 : 1
        : actor.archetype === 'neutral'
          ? farm ? 4 : 2
          : 1;
    for (let i = 0; i < weight; i += 1) weighted.push(actor);
  }
  const picked = weighted[Math.floor(rng() * weighted.length)] ?? actors[0];
  const chance =
    picked.archetype === 'corsair'
      ? farm ? 0.45 : 0.1
      : picked.archetype === 'neutral'
        ? location.type === 'city' ? 0.03 : farm ? 0.2 : 0.1
        : 0.03;
  if (rng() >= Math.min(0.95, chance * Math.max(1, chanceMultiplier))) return null;
  return picked;
}

/**
 * v1.81: the squad that meets the player in an actor ambush.
 *
 * `rollActorHelpers` coin-flips whether mates show up. For an ambusher weaker
 * than the player that coin flip would silently return it to the lone attack the
 * level rule just forbade, so when it applies the first mate is taken without
 * the flip — the pack is the reason the ambush is allowed at all.
 */
export function actorAmbushGroup(
  db: Database.Database,
  ambusher: LocationActor,
  characterLevel?: number,
  rng: () => number = Math.random,
): LocationActor[] {
  const helpers = rollActorHelpers(db, ambusher, rng);
  if (
    characterLevel === undefined ||
    ambusher.level >= characterLevel ||
    helpers.length > 0
  ) {
    return helpers;
  }
  const mate = actorMates(db, ambusher)[0];
  return mate ? [...helpers, mate] : helpers;
}
