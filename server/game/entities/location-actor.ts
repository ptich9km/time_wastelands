// v0.5: generated location actors ("stub players"). They are seeded once per
// character with a deterministic PRNG, live in every location and can be
// attacked; a random one may ambush the player on arrival.

import type Database from 'better-sqlite3';
import type { WorldFile } from '../../schemas/world';
import type { Mob } from '../../schemas/mobs';
import type { Item } from '../../schemas/items';
import type { Character } from './character';
import { activeCharacterId } from '../../db/context';
import { FACTIONS, getFaction, type FactionDef } from './faction';

export const ACTOR_NAME_KEYS = Array.from(
  { length: 20 },
  (_, index) => `actor.name.${index + 1}`,
);

export interface ActorEquipment {
  weaponId: string | null;
  armor: {
    head: string | null;
    torso: string | null;
    legs: string | null;
  };
}

export interface LocationActor {
  id: number;
  characterId: number;
  locationId: string;
  nameKey: string;
  factionId: string;
  level: number;
  hp: number;
  hpMax: number;
  weaponId: string | null;
  equipment: ActorEquipment;
  status: 'alive' | 'dead';
}

interface ActorRow {
  id: number;
  character_id: number;
  location_id: string;
  name_key: string;
  faction_id: string;
  level: number;
  hp: number;
  hp_max: number;
  weapon_id: string | null;
  equipment_json: string | null;
  status: 'alive' | 'dead';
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
          legs: parsed.armor?.legs ?? null,
        },
      };
    } catch {
      // Fall through to the legacy weapon-only shape.
    }
  }
  return { weaponId, armor: { head: null, torso: null, legs: null } };
}

function toActor(row: ActorRow): LocationActor {
  const equipment = parseEquipment(row.equipment_json, row.weapon_id);
  return {
    id: row.id,
    characterId: row.character_id,
    locationId: row.location_id,
    nameKey: row.name_key,
    factionId: row.faction_id,
    level: row.level,
    hp: row.hp,
    hpMax: row.hp_max,
    weaponId: equipment.weaponId,
    equipment,
    status: row.status,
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

function countForType(type: string, rng: () => number): number {
  if (type === 'city') return 2 + Math.floor(rng() * 3);
  if (type === 'camp') return 1 + Math.floor(rng() * 3);
  if (type === 'road') return 1 + Math.floor(rng() * 3);
  if (type === 'dungeon') return 0;
  return Math.floor(rng() * 3);
}

function pickFaction(rng: () => number, index: number): FactionDef {
  if (index === 0) return FACTIONS[Math.floor(rng() * FACTIONS.length)];
  const start = Math.floor(rng() * FACTIONS.length);
  return FACTIONS[(start + index) % FACTIONS.length];
}

function pickActorEquipment(
  rng: () => number,
  factionId: string,
  level: number,
  items: Item[],
): ActorEquipment {
  const factionTag = `faction:${factionId}`;
  // v0.5-fix: a level-1 scavenger cannot carry a 12k-tag rifle. The price cap
  // keeps the guaranteed loot roughly proportional to the actor's level.
  const priceCap = 200 + level * 200;
  const weapons = items.filter(
    (item) =>
      item.type === 'weapon' &&
      item.tags.includes(factionTag) &&
      item.level <= level &&
      item.price <= priceCap,
  );
  const fallback = items.find(
    (item) =>
      item.type === 'weapon' &&
      item.tags.includes(factionTag) &&
      item.factionRep === 0,
  );
  const weapon = weapons.length > 0
    ? weapons[Math.floor(rng() * weapons.length)]
    : fallback;
  const armor = { head: null, torso: null, legs: null } as ActorEquipment['armor'];
  for (const slot of ['head', 'torso', 'legs'] as const) {
    const candidates = items.filter(
      (item) =>
        item.type === 'armor' &&
        item.slot === slot &&
        item.level <= level &&
        item.price <= priceCap,
    );
    if (candidates.length > 0 && rng() < 0.45) {
      armor[slot] = candidates[Math.floor(rng() * candidates.length)].id;
    }
  }
  return { weaponId: weapon?.id ?? null, armor };
}

/** Creates the actor cast for this character once; later calls are no-ops. */
export function ensureLocationActors(
  db: Database.Database,
  world: WorldFile,
  character: Character,
  items: Item[] = [],
): void {
  const characterId = activeCharacterId(db);
  const existing = db
    .prepare('SELECT COUNT(*) AS count FROM location_actors WHERE character_id = ?')
    .get(characterId) as { count: number };
  if (existing.count > 0) {
    // Old saves predate the random gear columns: fill them once, without
    // changing the seeded cast.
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
    return;
  }

  const insert = db.prepare(
    `INSERT INTO location_actors
       (character_id, location_id, name_key, faction_id, level, hp, hp_max,
        weapon_id, equipment_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  const seed = hashString(`actors:${characterId}:${character.name}`);
  const rng = seededRandom(seed);
  const run = db.transaction(() => {
    for (const location of world.locations) {
      const count = countForType(location.type, rng);
      for (let index = 0; index < count; index += 1) {
        const faction = pickFaction(rng, index);
        const [minLevel, maxLevel] = location.levelRange;
        const level = minLevel + Math.floor(rng() * Math.max(1, maxLevel - minLevel + 1));
        const hpMax = 40 + level * 12;
        const nameKey = ACTOR_NAME_KEYS[Math.floor(rng() * ACTOR_NAME_KEYS.length)];
        const equipment = pickActorEquipment(rng, faction.id, level, items);
        insert.run(
          characterId,
          location.id,
          nameKey,
          faction.id,
          level,
          hpMax,
          hpMax,
          equipment.weaponId ?? faction.defaultWeaponId,
          JSON.stringify(equipment),
        );
      }
    }
  });
  run();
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
  // The battle engine has no mob armor model, so visible actor armor is folded
  // into effective HP instead of staying cosmetic.
  let armorRating = 0;
  for (const slot of ['head', 'torso', 'legs'] as const) {
    const armorId = actor.equipment.armor[slot];
    const armor = armorId
      ? items.find((item) => item.type === 'armor' && item.id === armorId)
      : undefined;
    if (armor && armor.type === 'armor') armorRating += armor.armor[slot] ?? 0;
  }
  const lootEntries = [
    { itemId: 'army_tag', weight: 1, qty: [1, 2] as [number, number] },
    ...(weapon ? [{ itemId: weapon.id, weight: 1, qty: [1, 1] as [number, number] }] : []),
    ...(['head', 'torso', 'legs'] as const)
      .map((slot) => actor.equipment.armor[slot])
      .filter((id): id is string => Boolean(id))
      .map((itemId) => ({ itemId, weight: 1, qty: [1, 1] as [number, number] })),
  ];
  return {
    id: `actor_${actor.id}`,
    nameKey: actor.nameKey,
    descriptionKey: faction?.nameKey,
    level,
    hp: actor.hp + Math.round(armorRating * 1.5),
    stats: {
      str: 5 + Math.floor(level / 2),
      agi: 4 + Math.floor(level / 2),
      int: 3 + Math.floor(level / 3),
      end: 4 + Math.floor(level / 2),
      per: 4 + Math.floor(level / 2),
      intel: 2 + Math.floor(level / 3),
    },
    attack: {
      min: weaponDamage.min,
      max: weaponDamage.max,
      pen: weaponPen,
      range: weaponRange,
    },
    ai: 'aggressive',
    moveAp: 4,
    attackAp: 10,
    xp: 0,
    loot: {
      guaranteed: lootEntries,
      rare: [
        { itemId: ammoId, weight: 35, qty: [1, 2] },
        { itemId: 'medkit', weight: 15, qty: [1, 1] },
      ],
    },
    spawnLevelRange: [1, 50],
    tags: ['human', 'faction_npc', 'stub', `faction:${actor.factionId}`],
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
): void {
  if (status !== 'victory') return;
  const ids = participantRefs
    .filter((refId) => refId.startsWith('actor_'))
    .map((refId) => Number(refId.slice('actor_'.length)))
    .filter((id) => Number.isInteger(id) && id > 0);
  if (ids.length === 0) return;
  const update = db.prepare(
    "UPDATE location_actors SET status = 'dead' WHERE character_id = ? AND id = ?",
  );
  for (const id of ids) update.run(activeCharacterId(db), id);
}

export function rollActorAmbush(
  db: Database.Database,
  locationId: string,
  rng: () => number = Math.random,
  chance = 0.12,
): LocationActor | null {
  if (rng() >= chance) return null;
  const actors = getLocationActors(db, locationId);
  if (actors.length === 0) return null;
  return actors[Math.floor(rng() * actors.length)] ?? null;
}
