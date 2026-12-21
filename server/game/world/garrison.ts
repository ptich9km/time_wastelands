// v0.48: local garrison materialization. The strategic layer stores a single
// `garrison` number; this module turns it into a small, resolvable battle squad
// (captain + guards) and applies the capture back to `location_strategy`.

import type Database from 'better-sqlite3';
import { npcHpBonus } from '../entities/npc-stats';
import type { GameData } from '../../schemas/loader';
import type { Location } from '../../schemas/world';
import type { Mob } from '../../schemas/mobs';
import type { BattleState } from '../battle/state';
import { getPatrolMob, scalePatrolMob, type TerritorialFactionDef } from '../entities/faction';
import { FACTIONS } from '../../data/factions';
import { addFeedEvent } from '../../db/feed-repo';
import {
  getLocationStrategy,
  saveLocationStrategy,
} from '../../db/strategy-repo';

export const GARRISON_MAX_SQUAD = 6;

export function garrisonSquadSize(strength: number): number {
  if (strength <= 0) return 0;
  return Math.max(1, Math.min(GARRISON_MAX_SQUAD, Math.ceil(strength / 12)));
}

export function garrisonMobId(locationId: string, index: number): string {
  return `garrison_${locationId}_${index + 1}`;
}

function factionFor(controllerId: string | null): TerritorialFactionDef {
  return (
    FACTIONS.find((faction) => faction.id === controllerId) ?? FACTIONS[0]!
  );
}

function neutralBase(
  gameData: GameData,
  level: number,
): { base: Mob; nameKey: string } {
  const raw =
    gameData.mobs.mobs.find((mob) => mob.id === 'bandit_brute') ??
    gameData.mobs.mobs[0]!;
  return {
    base: scalePatrolMob(raw, level),
    nameKey: 'mob.garrison_militia.name',
  };
}

/**
 * Build the local squad from the aggregate. The ids are synthetic but stable;
 * `garrisonMobsForState` reconstructs the same definitions for every action and
 * for the loot/XP sync, so the engine can resolve them without the data roster.
 */
export function buildGarrisonMobs(
  gameData: GameData,
  location: Location,
  controllerId: string | null,
  strength: number,
): Mob[] {
  const size = garrisonSquadSize(strength);
  if (size === 0) return [];
  const neutral = !controllerId || controllerId === 'neutral';
  const faction = neutral ? null : factionFor(controllerId);
  const level = Math.max(1, Math.min(22, location.levelRange[1]));
  const neutralData = neutral ? neutralBase(gameData, level) : null;
  const base = neutralData
    ? neutralData.base
    : (getPatrolMob(faction!.npc.mobId, level) ??
      gameData.mobs.mobs.find((mob) => mob.id === faction!.npc.mobId) ??
      gameData.mobs.mobs[0]!);
  const nameKey = neutralData ? neutralData.nameKey : faction!.npc.nameKey;
  const controllerTag = faction ? `faction:${faction.id}` : 'neutral';
  const mobs: Mob[] = [];
  for (let index = 0; index < size; index += 1) {
    const captain = index === 0;
    const id = garrisonMobId(location.id, index);
    const hp = Math.max(
      1,
      Math.round(base.hp * (captain ? 1.35 : 0.85) * (1 + strength / 200)),
    );
    mobs.push({
      ...base,
      id,
      nameKey,
      descriptionKey: 'ui.garrison.desc',
      level,
      hp,
      hpBonus: npcHpBonus(hp, base.stats.end),
      ai: captain ? 'aggressive' : 'skirmisher',
      abilities: [],
      tags: [
        ...base.tags.filter((tag) => !tag.startsWith('faction:')),
        'human',
        'garrison',
        controllerTag,
        captain ? 'garrison_captain' : 'garrison_guard',
      ],
      loot: captain
        ? base.loot
        : {
            ...base.loot,
            guaranteed: [
              {
                itemId: 'army_tag',
                weight: 1,
                qty: [1, 2],
              },
            ],
            rare: [],
          },
      spawnLevelRange: [1, 50],
    });
  }
  return mobs;
}

/** Rebuild the same squad from battle context for later actions and sync. */
export function garrisonMobsForState(
  state: BattleState,
  gameData: GameData,
): Mob[] {
  const locationId = state.context.garrisonLocationId;
  const controllerId = state.context.garrisonControllerId;
  const strength = state.context.garrisonStrength;
  if (!locationId || !controllerId || !strength) return [];
  const location = gameData.world.locations.find((entry) => entry.id === locationId);
  if (!location) return [];
  return buildGarrisonMobs(gameData, location, controllerId, strength);
}

/**
 * A failed assault still costs the defenders men. The strategic tick then
 * replenishes them from faction supplies, which makes repeated attacks a real
 * war of attrition instead of a binary retry.
 */
export function applyGarrisonDefeat(
  db: Database.Database,
  world: GameData['world'],
  state: BattleState,
): { controllerId: string | null; garrison: number } | null {
  if (state.status !== 'defeat') return null;
  const locationId = state.context.garrisonLocationId;
  const strength = state.context.garrisonStrength;
  if (!locationId || !strength) return null;
  const location = world.locations.find((entry) => entry.id === locationId);
  if (!location) return null;
  const previous = getLocationStrategy(db, locationId);
  const garrison = Math.max(1, Math.floor(strength * 0.9));
  saveLocationStrategy(db, {
    locationId,
    controllerId: previous?.controllerId ?? null,
    garrison,
    unrest: Math.min(100, (previous?.unrest ?? 0) + 5),
    resourceKind: previous?.resourceKind ?? null,
    updatedAt: new Date().toISOString(),
  });
  addFeedEvent(db, 'garrison_defended', {
    locationId,
    locationNameKey: location.nameKey,
    garrison,
  });
  return { controllerId: previous?.controllerId ?? null, garrison };
}

/**
 * Victory changes the strategic controller of the assaulted location. A
 * faction capture leaves a small garrison; a neutral character liberates the
 * place (no controller, no garrison). Returns the new state for logging/tests.
 */
export function applyGarrisonVictory(
  db: Database.Database,
  world: GameData['world'],
  state: BattleState,
  factionId: string | null,
): { controllerId: string | null; garrison: number } | null {
  if (state.status !== 'victory') return null;
  const locationId = state.context.garrisonLocationId;
  const strength = state.context.garrisonStrength;
  if (!locationId || !strength) return null;
  const location = world.locations.find((entry) => entry.id === locationId);
  if (!location) return null;
  const previous = getLocationStrategy(db, locationId);
  const garrison = factionId ? Math.max(1, Math.floor(strength * 0.35)) : 0;
  const now = new Date().toISOString();
  saveLocationStrategy(db, {
    locationId,
    controllerId: factionId,
    garrison,
    unrest: Math.min(100, (previous?.unrest ?? 0) + 20),
    resourceKind: previous?.resourceKind ?? null,
    updatedAt: now,
  });
  if (factionId) {
    const faction = FACTIONS.find((entry) => entry.id === factionId);
    addFeedEvent(db, 'faction_capture', {
      factionId,
      nameKey: faction?.nameKey ?? `faction.${factionId}.name`,
      locationId,
      locationNameKey: location.nameKey,
      previousFactionId: previous?.controllerId ?? null,
    });
  } else {
    addFeedEvent(db, 'location_liberated', {
      locationId,
      locationNameKey: location.nameKey,
    });
  }
  return { controllerId: factionId, garrison };
}
