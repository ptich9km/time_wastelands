// v0.5: generated location actors ("stub players"). They are seeded once per
// character with a deterministic PRNG, live in every location and can be
// attacked; a random one may ambush the player on arrival.

import type Database from 'better-sqlite3';
import type { WorldFile } from '../../schemas/world';
import type { Mob } from '../../schemas/mobs';
import type { Character } from './character';
import { activeCharacterId } from '../../db/context';
import { FACTIONS, getFaction, type FactionDef } from './faction';

export const ACTOR_NAME_KEYS = Array.from(
  { length: 20 },
  (_, index) => `actor.name.${index + 1}`,
);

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
  status: 'alive' | 'dead';
}

function toActor(row: ActorRow): LocationActor {
  return {
    id: row.id,
    characterId: row.character_id,
    locationId: row.location_id,
    nameKey: row.name_key,
    factionId: row.faction_id,
    level: row.level,
    hp: row.hp,
    hpMax: row.hp_max,
    weaponId: row.weapon_id,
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

/** Creates the actor cast for this character once; later calls are no-ops. */
export function ensureLocationActors(
  db: Database.Database,
  world: WorldFile,
  character: Character,
): void {
  const characterId = activeCharacterId(db);
  const existing = db
    .prepare('SELECT COUNT(*) AS count FROM location_actors WHERE character_id = ?')
    .get(characterId) as { count: number };
  if (existing.count > 0) return;

  const insert = db.prepare(
    `INSERT INTO location_actors
       (character_id, location_id, name_key, faction_id, level, hp, hp_max, weapon_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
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
        insert.run(
          characterId,
          location.id,
          nameKey,
          faction.id,
          level,
          hpMax,
          hpMax,
          faction.defaultWeaponId,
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

export function actorToMob(actor: LocationActor): Mob {
  const faction = getFaction(actor.factionId);
  const level = Math.max(1, actor.level);
  return {
    id: `actor_${actor.id}`,
    nameKey: actor.nameKey,
    descriptionKey: faction?.nameKey,
    level,
    hp: actor.hp,
    stats: {
      str: 5 + Math.floor(level / 2),
      agi: 4 + Math.floor(level / 2),
      int: 3 + Math.floor(level / 3),
      end: 4 + Math.floor(level / 2),
      per: 4 + Math.floor(level / 2),
      intel: 2 + Math.floor(level / 3),
    },
    attack: {
      min: 6 + level * 2,
      max: 10 + level * 3,
      pen: Math.min(60, 10 + level * 2),
      range: 6,
    },
    ai: 'aggressive',
    moveAp: 4,
    attackAp: 10,
    xp: 0,
    loot: {
      guaranteed: [{ itemId: 'army_tag', weight: 1, qty: [1, 2] }],
      rare: [{ itemId: 'ammo_light', weight: 35, qty: [1, 1] }],
    },
    spawnLevelRange: [1, 50],
    tags: ['human', 'faction_npc', 'stub', `faction:${actor.factionId}`],
  };
}

/** Every actor mob, dead included: sync needs the definitions after a fight. */
export function getActorMobs(db: Database.Database): Mob[] {
  return getAllActorRows(db).map(actorToMob);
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
