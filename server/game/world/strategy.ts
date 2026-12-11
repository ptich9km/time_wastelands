// v0.46: two-level living world.
//
// The strategic layer owns faction resources, location control, garrisons and
// diplomacy for the whole map. It is deliberately aggregate: no individual
// bullets, pathfinding or per-agent inventory. The local layer (battles,
// actors, world_agents) is materialized only around the player's bubble.
//
// A faction at war picks one border target per tick, resolves the fight with a
// power roll, and changes the controller. Locations inside the player's bubble
// are skipped: those are handled by the local game, not by OOS dice.

import type Database from 'better-sqlite3';
import type { GameData } from '../../schemas/loader';
import type { Location } from '../../schemas/world';
import { FACTIONS } from '../../data/factions';
import { addFeedEvent } from '../../db/feed-repo';
import { safeZoneLocationIds } from './safe-zone';
import {
  listFactionStrategies,
  listLocationStrategies,
  listRelations,
  saveFactionStrategy,
  saveLocationStrategy,
  saveRelation,
  type FactionRelation,
  type FactionStrategy,
  type LocationStrategy,
} from '../../db/strategy-repo';

export const STRATEGY_TICK_MS = 5 * 60 * 1000;
export const STRATEGY_MAX_CATCHUP = 96;
const STRATEGY_META_KEY = 'strategy_tick_at';
/** Hard ceiling for a faction army; regeneration stops spending at the cap. */
const MILITARY_CAP = 80;
/** An army this large presses even a fortified target it is unlikely to take. */
const ATTACK_COMMITMENT_ARMY = 40;

function mulberry32(seed: number): () => number {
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

function factionNameKey(id: string): string {
  return FACTIONS.find((faction) => faction.id === id)?.nameKey ?? `faction.${id}.name`;
}

function relationKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function resourceKind(location: Location): string | null {
  if (location.type === 'city' || location.type === 'camp') return 'supplies';
  if (location.type === 'mine') return 'scrap';
  if (location.type === 'ruins' || location.type === 'waste') return 'polymer';
  return null;
}

function garrisonCap(location: Location): number {
  if (location.factionBase) return 80;
  if (location.type === 'city') return 50;
  if (location.type === 'camp' || location.type === 'mine') return 30;
  if (location.type === 'ruins' || location.type === 'waste') return 20;
  return 5;
}

function initialGarrison(location: Location): number {
  const cap = garrisonCap(location);
  if (!location.controllingFaction) {
    // v0.49: neutral ground has local militia, so a faction can take it with a
    // real local fight instead of a free button. Cities are the hardest.
    if (location.type === 'city') return Math.min(cap, 12);
    if (location.type === 'camp') return Math.min(cap, 8);
    if (location.type === 'mine' || location.type === 'ruins') {
      return Math.min(cap, 5 + Math.floor(location.levelRange[1] / 2));
    }
    if (location.type === 'waste') return Math.min(cap, 4);
    return Math.min(cap, 3);
  }
  if (location.factionBase) return cap;
  const base =
    location.type === 'city'
      ? 35 + location.levelRange[1]
      : location.type === 'camp' || location.type === 'mine'
        ? 10 + location.levelRange[1]
        : 5 + Math.floor(location.levelRange[1] / 2);
  return Math.min(cap, Math.max(1, base));
}

function fortification(location: Location): number {
  if (location.factionBase) return 30;
  if (location.type === 'city') return 20;
  if (location.type === 'camp' || location.type === 'mine') return 10;
  return 5;
}

/** The player's high-fidelity bubble: current location plus direct neighbours. */
export function bubbleForLocation(
  gameData: GameData,
  locationId: string | null | undefined,
): Set<string> {
  const bubble = new Set<string>();
  if (!locationId) return bubble;
  const current = gameData.world.locations.find((entry) => entry.id === locationId);
  if (!current) return bubble;
  bubble.add(current.id);
  for (const connection of current.connections) bubble.add(connection.to);
  return bubble;
}

const NEUTRAL_GARRISON_BACKFILL_KEY = 'neutral_garrison_v049_migrated';

function ensureMissingLocationStrategies(
  db: Database.Database,
  gameData: GameData,
): void {
  const existing = new Set(
    listLocationStrategies(db).map((state) => state.locationId),
  );
  const now = new Date().toISOString();
  const apply = db.transaction(() => {
    for (const location of gameData.world.locations) {
      if (existing.has(location.id)) continue;
      saveLocationStrategy(db, {
        locationId: location.id,
        controllerId: location.controllingFaction ?? null,
        garrison: initialGarrison(location),
        unrest: 0,
        resourceKind: resourceKind(location),
        updatedAt: now,
      });
    }
  });
  apply();
}

function backfillNeutralGarrisons(
  db: Database.Database,
  gameData: GameData,
): void {
  if (metaGet(db, NEUTRAL_GARRISON_BACKFILL_KEY)) return;
  const states = new Map(
    listLocationStrategies(db).map((state) => [state.locationId, state]),
  );
  const now = new Date().toISOString();
  const apply = db.transaction(() => {
    for (const location of gameData.world.locations) {
      const state = states.get(location.id);
      if (!state || state.controllerId !== null || state.garrison > 0) continue;
      saveLocationStrategy(db, {
        ...state,
        garrison: initialGarrison(location),
        updatedAt: now,
      });
    }
    metaSet(db, NEUTRAL_GARRISON_BACKFILL_KEY, '1');
  });
  apply();
}

export function ensureStrategySeeded(db: Database.Database, gameData: GameData): void {
  if (listFactionStrategies(db).length > 0) {
    // v0.49: old saves seeded neutral locations with 0 militia; without this
    // one-time backfill the new local-claim route would reject them as
    // no_garrison. The flag keeps a later liberation at 0 from being undone.
    ensureMissingLocationStrategies(db, gameData);
    backfillNeutralGarrisons(db, gameData);
    return;
  }
  const now = new Date().toISOString();
  const apply = db.transaction(() => {
    for (const faction of FACTIONS) {
      saveFactionStrategy(db, {
        factionId: faction.id,
        supplies: 160,
        scrap: 90,
        polymer: 90,
        military: 45,
        morale: 60,
        updatedAt: now,
      });
    }
    for (const location of gameData.world.locations) {
      saveLocationStrategy(db, {
        locationId: location.id,
        controllerId: location.controllingFaction ?? null,
        garrison: initialGarrison(location),
        unrest: 0,
        resourceKind: resourceKind(location),
        updatedAt: now,
      });
    }
    for (let i = 0; i < FACTIONS.length; i += 1) {
      for (let j = i + 1; j < FACTIONS.length; j += 1) {
        const a = FACTIONS[i];
        const b = FACTIONS[j];
        const allied = a.allyId === b.id || b.allyId === a.id;
        const atWar = a.contract.targetFactionId === b.id || b.contract.targetFactionId === a.id;
        const state = allied ? 'alliance' : atWar ? 'war' : 'peace';
        saveRelation(db, {
          factionA: a.id,
          factionB: b.id,
          relation: allied ? 60 : atWar ? -50 : 0,
          state,
          updatedAt: now,
        });
      }
    }
    metaSet(db, STRATEGY_META_KEY, '0');
    metaSet(db, NEUTRAL_GARRISON_BACKFILL_KEY, '1');
  });
  apply();
}

function addIncome(
  faction: FactionStrategy,
  kind: string | null,
): void {
  // Every controlled location feeds its own garrison; otherwise expansion into
  // mines/ruins (which produce no supplies) is supply-negative and the layer
  // collapses after a single game day.
  faction.supplies += 1;
  if (!kind) return;
  if (kind === 'supplies') faction.supplies += 2;
  else if (kind === 'scrap') faction.scrap += 3;
  else if (kind === 'polymer') faction.polymer += 2;
}

function relationBetween(
  relations: Map<string, FactionRelation>,
  a: string,
  b: string,
): FactionRelation | null {
  return relations.get(relationKey(a, b)) ?? null;
}

function allyOf(factionId: string): string | null {
  return FACTIONS.find((faction) => faction.id === factionId)?.allyId ?? null;
}

/**
 * Whether a faction should commit its army to the chosen border target.
 *
 * A small army (< 40) holds when the target's garrison plus fortifications is
 * above its expected attack (0.75 × military + ally support). Without this the
 * faction attacked at the 10-army gate, lost, dropped below the gate again and
 * never accumulated a real army. A large army still presses fortified targets
 * so a war can grind a capital down instead of freezing on the border.
 */
export function shouldCommitAttack(
  military: number,
  defense: number,
  allyAttack = 0,
): boolean {
  if (military < 10) return false;
  if (military >= ATTACK_COMMITMENT_ARMY) return true;
  return defense <= military * 0.75 + allyAttack;
}

function tickStrategy(
  db: Database.Database,
  gameData: GameData,
  now: number,
  rng: () => number,
  bubble: Set<string>,
): void {
  const nowIso = new Date(now).toISOString();
  const factions = new Map(
    listFactionStrategies(db).map((state) => [state.factionId, state]),
  );
  const locations = new Map(
    listLocationStrategies(db).map((state) => [state.locationId, state]),
  );
  const relations = new Map(
    listRelations(db).map((state) => [relationKey(state.factionA, state.factionB), state]),
  );
  const locationById = new Map(gameData.world.locations.map((loc) => [loc.id, loc]));
  const safeZoneLocations = safeZoneLocationIds(gameData);

  // 1. Income, upkeep and garrison reinforcement.
  for (const state of locations.values()) {
    if (!state.controllerId) {
      // v0.49: neutral militia also recovers after a failed local assault.
      const neutralLocation = locationById.get(state.locationId);
      if (neutralLocation) {
        const target = initialGarrison(neutralLocation);
        if (state.garrison < target) {
          state.garrison = Math.min(target, state.garrison + 1);
        }
      }
      continue;
    }
    const faction = factions.get(state.controllerId);
    if (!faction) continue;
    addIncome(faction, state.resourceKind);
    if (faction.supplies >= 1) faction.supplies -= 1;
    else {
      faction.supplies = 0;
      state.unrest += 2;
      state.garrison = Math.max(0, state.garrison - 1);
    }
    const location = locationById.get(state.locationId);
    const cap = location ? garrisonCap(location) : 20;
    if (state.garrison < cap && faction.scrap >= 2 && faction.supplies >= 2) {
      state.garrison = Math.min(cap, state.garrison + 1);
      faction.scrap -= 2;
      faction.supplies -= 2;
    }
    if (faction.supplies > 20) state.unrest = Math.max(0, state.unrest - 1);
    else state.unrest = Math.min(100, state.unrest + 1);
  }

  // 2. Peacetime military regeneration, paid from the same stockpile.
  for (const faction of factions.values()) {
    // Every faction has a minimum strategic trickle (trade, black market,
    // home production). Without it a faction whose territory has no mines or
    // no supply sites can never rebuild an army and is locked out forever.
    faction.supplies += 1;
    faction.scrap += 1;
    if (
      faction.military < MILITARY_CAP &&
      faction.scrap >= 3 &&
      faction.supplies >= 3
    ) {
      faction.military = Math.min(MILITARY_CAP, faction.military + 1);
      faction.scrap -= 3;
      faction.supplies -= 3;
    }
    faction.morale = Math.max(
      0,
      Math.min(100, faction.morale + (faction.supplies > 30 ? 1 : -1)),
    );
    faction.updatedAt = nowIso;
  }

  // 3. Diplomatic drift: exhausted wars become truces, long truces become peace.
  for (const relation of relations.values()) {
    const a = factions.get(relation.factionA);
    const b = factions.get(relation.factionB);
    if (!a || !b) continue;
    if (relation.state === 'war') {
      relation.relation = Math.max(-100, relation.relation - 1);
      if (a.military < 15 && b.military < 15 && rng() < 0.3) {
        relation.state = 'truce';
        relation.relation = Math.min(100, relation.relation + 15);
        addFeedEvent(db, 'faction_truce', {
          factionA: a.factionId,
          factionB: b.factionId,
          nameKeyA: factionNameKey(a.factionId),
          nameKeyB: factionNameKey(b.factionId),
        });
      }
    } else if (relation.state === 'truce') {
      relation.relation = Math.min(100, relation.relation + 2);
      if (relation.relation >= 20 && rng() < 0.15) {
        relation.state = 'peace';
        addFeedEvent(db, 'faction_peace', {
          factionA: a.factionId,
          factionB: b.factionId,
          nameKeyA: factionNameKey(a.factionId),
          nameKeyB: factionNameKey(b.factionId),
        });
      }
    } else if (relation.state === 'peace') {
      // Peacetime relations drift toward neutral, but border incidents can
      // still restart a war. Without this branch the map froze after the first
      // truce because relation never moved again.
      if (relation.relation > 0) relation.relation -= 1;
      else relation.relation = Math.max(-100, relation.relation - 1);
      if (rng() < 0.05) {
        relation.relation = Math.max(-100, relation.relation - 15);
      }
      if (relation.relation <= -50) {
        relation.state = 'war';
        addFeedEvent(db, 'faction_war', {
          factionA: a.factionId,
          factionB: b.factionId,
          nameKeyA: factionNameKey(a.factionId),
          nameKeyB: factionNameKey(b.factionId),
        });
      }
    }
    relation.updatedAt = nowIso;
  }

  // 4. One OOS attack per faction per tick. Bubble locations are excluded.
  const attacked = new Set<string>();
  for (const faction of factions.values()) {
    if (faction.military < 10 || attacked.has(faction.factionId)) continue;
    const candidates: Array<{
      source: LocationStrategy;
      target: LocationStrategy;
      location: Location;
      defense: number;
    }> = [];
    for (const source of locations.values()) {
      if (source.controllerId !== faction.factionId) continue;
      const sourceLocation = locationById.get(source.locationId);
      if (!sourceLocation) continue;
      for (const connection of sourceLocation.connections) {
        const target = locations.get(connection.to);
        const targetLocation = locationById.get(connection.to);
        if (!target || !targetLocation) continue;
        if (safeZoneLocations.has(target.locationId) || targetLocation.freeCity) continue;
        const targetController = target.controllerId;
        if (targetController === faction.factionId) continue;
        // Enemy territory needs a war; neutral ground can always be taken.
        if (targetController) {
          const relation = relationBetween(relations, faction.factionId, targetController);
          if (!relation || relation.state !== 'war') continue;
        }
        if (bubble.has(source.locationId) || bubble.has(target.locationId)) continue;
        const ally = targetController ? allyOf(targetController) : null;
        const allyState = ally ? factions.get(ally) : null;
        const allyDefense =
          allyState && ally && targetController && relationBetween(relations, targetController, ally)?.state === 'alliance'
            ? allyState.military * 0.15
            : 0;
        const defense =
          target.garrison * 0.8 + fortification(targetLocation) + allyDefense;
        candidates.push({ source, target, location: targetLocation, defense });
      }
    }
    if (candidates.length === 0) continue;
    candidates.sort((a, b) => a.defense - b.defense || a.location.id.localeCompare(b.location.id));
    const chosen = candidates[0]!;
    const ally = allyOf(faction.factionId);
    const allyState = ally ? factions.get(ally) : null;
    const allyAttack =
      allyState && ally && relationBetween(relations, faction.factionId, ally)?.state === 'alliance'
        ? allyState.military * 0.15
        : 0;
    if (!shouldCommitAttack(faction.military, chosen.defense, allyAttack)) continue;
    attacked.add(faction.factionId);
    const attackPower =
      faction.military * (0.5 + rng() * 0.5) + allyAttack;
    const defensePower =
      chosen.target.garrison * (0.7 + rng() * 0.3) +
      fortification(chosen.location);
    const defender = chosen.target.controllerId
      ? factions.get(chosen.target.controllerId)
      : null;
    if (attackPower > defensePower) {
      const previous = chosen.target.controllerId;
      chosen.target.controllerId = faction.factionId;
      chosen.target.garrison = Math.max(
        2,
        Math.floor((attackPower - defensePower) * 0.5),
      );
      chosen.target.unrest = Math.min(100, chosen.target.unrest + 15);
      faction.military = Math.max(0, faction.military - 5);
      if (defender) defender.military = Math.max(0, defender.military - 4);
      const relation = previous
        ? relationBetween(relations, faction.factionId, previous)
        : null;
      if (relation) relation.relation = Math.max(-100, relation.relation - 5);
      addFeedEvent(db, 'faction_capture', {
        factionId: faction.factionId,
        nameKey: factionNameKey(faction.factionId),
        locationId: chosen.location.id,
        locationNameKey: chosen.location.nameKey,
        previousFactionId: previous,
      });
    } else {
      chosen.target.garrison = Math.max(
        1,
        chosen.target.garrison - Math.max(1, Math.floor(attackPower * 0.1)),
      );
      faction.military = Math.max(0, faction.military - Math.max(1, Math.floor(attackPower * 0.15)));
      addFeedEvent(db, 'faction_repelled', {
        factionId: faction.factionId,
        nameKey: factionNameKey(faction.factionId),
        locationId: chosen.location.id,
        locationNameKey: chosen.location.nameKey,
      });
    }
    chosen.target.updatedAt = nowIso;
    chosen.source.updatedAt = nowIso;
  }

  // 5. Persist.
  const persist = db.transaction(() => {
    for (const faction of factions.values()) saveFactionStrategy(db, faction);
    for (const location of locations.values()) saveLocationStrategy(db, location);
    for (const relation of relations.values()) saveRelation(db, relation);
  });
  persist();
}

/**
 * Lazy strategic tick with bounded catch-up. The player's bubble is passed by
 * the read routes; locations inside it are never captured by an OOS dice roll.
 */
export function ensureStrategyTick(
  db: Database.Database,
  gameData: GameData,
  now = Date.now(),
  rng?: () => number,
  bubble: Set<string> = new Set(),
): void {
  ensureStrategySeeded(db, gameData);
  const last = Number(metaGet(db, STRATEGY_META_KEY) ?? 0);
  if (Number.isFinite(last) && last > 0 && now - last < STRATEGY_TICK_MS) return;
  const elapsed = Number.isFinite(last) && last > 0 ? now - last : STRATEGY_TICK_MS;
  const steps = Math.max(1, Math.min(STRATEGY_MAX_CATCHUP, Math.floor(elapsed / STRATEGY_TICK_MS)));
  for (let i = 0; i < steps; i += 1) {
    const tickTime = now - (steps - i - 1) * STRATEGY_TICK_MS;
    const random = rng ?? mulberry32(tickTime ^ 0x9e3779b9);
    tickStrategy(db, gameData, tickTime, random, bubble);
  }
  metaSet(db, STRATEGY_META_KEY, String(now));
}

/** Display snapshot for the location/feed screens. */
export function getStrategySnapshot(
  db: Database.Database,
  gameData: GameData,
  visible?: Set<string>,
): {
  factions: Array<FactionStrategy & { nameKey: string }>;
  relations: FactionRelation[];
  locations: Array<LocationStrategy & { nameKey: string }>;
} {
  const nameById = new Map(
    gameData.world.locations.map((location) => [location.id, location.nameKey]),
  );
  return {
    factions: listFactionStrategies(db).map((state) => ({
      ...state,
      nameKey: factionNameKey(state.factionId),
    })),
    relations: listRelations(db),
    locations: listLocationStrategies(db)
      .filter((state) => !visible || visible.has(state.locationId))
      .map((state) => ({
        ...state,
        nameKey: nameById.get(state.locationId) ?? `location.${state.locationId}.name`,
      })),
  };
}
