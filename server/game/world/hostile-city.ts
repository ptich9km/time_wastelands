// v0.72: WoW-style hostile faction cities. A character who belongs to an enemy
// faction cannot walk into a faction city peacefully: guards and local faction
// members attack on arrival. Neutral characters and allies may enter.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Character } from '../entities/character';
import type { Location } from '../../schemas/world';
import type { Mob } from '../../schemas/mobs';
import { getFaction, getPatrolMob } from '../entities/faction';
import { effectiveControllerId } from './control';
import {
  actorToMob,
  ensureLocationActors,
  getLocationActors,
} from '../entities/location-actor';

/** True only when both ids are territorial factions that are not allied. */
export function isFactionHostile(a: string | null, b: string | null): boolean {
  if (!a || !b || a === b) return false;
  const fa = getFaction(a);
  const fb = getFaction(b);
  if (!fa || !fb || fa.kind !== 'territorial' || fb.kind !== 'territorial') return false;
  return fa.allyId !== fb.id && fb.allyId !== fa.id;
}

/** Controller faction id when this city is hostile to the character, else null. */
export function hostileCityController(
  db: Database.Database,
  _gameData: GameData,
  character: Character,
  location: Location,
): string | null {
  if (location.type !== 'city') return null;
  if (!character.faction_id) return null;
  const controller = effectiveControllerId(db, location);
  return isFactionHostile(character.faction_id, controller) ? controller : null;
}

export interface HostileCityDefenders {
  controllerId: string;
  patrolLevel: number;
  mobs: Mob[];
}

/**
 * Builds the welcoming committee: two city guards of the controlling faction
 * (scaled to the city's upper level band) plus up to two local faction actors.
 */
export function buildHostileCityDefenders(
  db: Database.Database,
  gameData: GameData,
  character: Character,
  location: Location,
  controllerId: string,
): HostileCityDefenders {
  const [minLevel, maxLevel] = location.levelRange;
  // v1.49: cities are level 1-3 hubs, so the old upper-band scaling pinned
  // every capital guard to level 3. Scale the welcoming committee to the
  // intruder's level (within the world's 1-22 range), never below the band.
  const bandLevel = Math.max(1, Math.min(22, maxLevel ?? Math.max(1, minLevel)));
  const patrolLevel = Math.max(bandLevel, Math.min(22, character.level));
  ensureLocationActors(
    db,
    gameData.world,
    character,
    gameData.items.items,
    undefined,
    gameData.serverConfig?.actors,
  );
  const mobs: Mob[] = [];
  const guard = getPatrolMob(`${controllerId}_patrol`, patrolLevel);
  if (guard) {
    mobs.push(guard, guard);
  }
  let locals = getLocationActors(db, location.id)
    .filter((actor) => actor.status === 'alive' && actor.factionId === controllerId);
  if (locals.length === 0) {
    // Captured or freshly seeded cities may have no controller-tagged locals.
    // Promote one resident so the welcoming party always includes guards AND
    // locals, as in a real faction city.
    const resident = getLocationActors(db, location.id).find(
      (actor) => actor.status === 'alive',
    );
    if (resident) {
      db.prepare(
        "UPDATE location_actors SET faction_id = ?, archetype = 'faction' WHERE id = ?",
      ).run(controllerId, resident.id);
      locals = getLocationActors(db, location.id).filter(
        (actor) => actor.status === 'alive' && actor.factionId === controllerId,
      );
    }
  }
  for (const actor of locals.slice(0, 2)) {
    mobs.push(actorToMob(actor, gameData.items.items));
  }
  // A captured city can temporarily have no controller actors; the guards
  // still make the arrival hostile.
  return { controllerId, patrolLevel, mobs };
}
