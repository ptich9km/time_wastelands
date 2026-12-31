// Stage 5e: mob AI — pure decisions, no side effects, RNG is injected.
// The engine applies the decisions inside runEnemyTurn.

import { hexDistance, hexKey, hexNeighbors, type HexCoord } from './hex';
import { hasLineOfSight, hasProjectilePath, hasThrowPath, inBounds, reachableHexes } from './los';
import { pendingAbilitiesOf, sideOf, type BattleState, type Obstacle, type Participant } from './state';
import type { Zone } from './actions';
import { effectMinMultiplier, effectMultiplier } from './formulas';
import type { BattleConfig } from '../../schemas/battle_config';
import type { Item } from '../../schemas/items';
import type { Mob, MobAbility } from '../../schemas/mobs';
import { buildLaserPath } from './laser';
import {
  MOB_EXPLOSIVE_MAX_ACTIVE_PER_SIDE,
  MOB_EXPLOSIVE_MIN_DISTANCE,
  MOB_EXPLOSIVE_MIN_ROUND,
  MOB_EXPLOSIVE_RADIUS,
  isLauncherItem,
  mobExplosiveActionCost,
  mobRocketReloadCost,
} from './mob-munitions';

/**
 * v1.72: true when a blast centred on `center` would also catch a living bot of
 * the caster's own side. NPC explosives now hurt teammates (the engine no
 * longer filters them out), so the AI has to check the landing area before it
 * fires or throws: a soldier does not shell its own squad.
 */
function blastHitsAllies(
  state: BattleState,
  mob: Participant,
  center: HexCoord,
  radius: number,
): boolean {
  const ownSide = sideOf(mob);
  return state.participants.some(
    (p) =>
      p.id !== mob.id &&
      p.hp > 0 &&
      sideOf(p) === ownSide &&
      hexDistance(p.hex, center) <= radius,
  );
}

export type MobDecision =
  | { type: 'move'; to: HexCoord }
  | {
      type: 'shoot';
      targetId: string;
      zone: Zone;
      // v1.07: robot laser short beam while the full beam is cooling down.
      maxRange?: number;
      damageMult?: number;
      laserShort?: boolean;
    }
  | { type: 'heal' }
  | {
      type: 'explosive';
      source: 'rocket' | 'throwable';
      itemId: string;
      targetId: string;
      targetHex: HexCoord;
      // v1.67: second planned throw/launcher shot with a spread target hex.
      second?: { itemId: string; targetHex: HexCoord };
    }
  | {
      type: 'telegraph';
      abilityId: string;
      targetId: string;
      targetHex: HexCoord;
      shape?: 'circle' | 'line';
      path?: HexCoord[];
      axis?: HexCoord[];
      width?: number;
    }
  | { type: 'wait' };

/**
 * v1.57: smart NPC aim-zone choice. Torso is the default (65%); legs 15%,
 * arms 10%, head 10%. The caller passes the battle RNG so outcomes stay
 * deterministic in tests and replayable from the engine stream.
 */
export const NPC_AIM_WEIGHTS: ReadonlyArray<{ zone: Zone; weight: number }> = [
  { zone: 'torso', weight: 0.65 },
  { zone: 'legs', weight: 0.15 },
  { zone: 'arms', weight: 0.1 },
  { zone: 'head', weight: 0.1 },
];

export function chooseNpcAimZone(rng: () => number): Zone {
  let roll = rng();
  if (!Number.isFinite(roll) || roll < 0) roll = 0;
  if (roll >= 1) roll = 0.999999;
  let cumulative = 0;
  for (const entry of NPC_AIM_WEIGHTS) {
    cumulative += entry.weight;
    if (roll < cumulative) return entry.zone;
  }
  return 'torso';
}

// Defaults come from mobs.json (moveAp/attackAp have schema defaults), but the
// engine keeps hard fallbacks for hand-built states in tests.
export function mobMoveAp(def: Mob | null, mob?: Participant): number {
  const base = def?.moveAp ?? 4;
  if (!mob) return base;
  const mult = effectMultiplier(mob.effects, 'moveCostMultiplier');
  return Math.max(1, Math.ceil(base * mult));
}

export function mobAttackAp(def: Mob | null): number {
  return def?.attackAp ?? 8;
}

function mobDefOf(mob: Participant, mobs: Mob[]): Mob | null {
  return mobs.find((m) => m.id === mob.refId) ?? null;
}

function chooseMobAbility(params: {
  mob: Participant;
  def: Mob;
  distance: number;
  hasLos: boolean;
  hpPct: number;
  healTarget: Participant | null;
  allyCount: number;
  // v1.07: cap active laser telegraphs from one side to avoid a laser wall.
  activeLaserTelegraphs: number;
}): MobAbility | null {
  const { mob, def, distance, hasLos, hpPct, healTarget, allyCount, activeLaserTelegraphs } =
    params;
  for (const ability of def.abilities ?? []) {
    if (hpPct > ability.belowHpPct) continue;
    if (ability.kind === 'heal_allies') {
      if (!healTarget) continue;
      if (hexDistance(mob.hex, healTarget.hex) > ability.range) continue;
    } else if (ability.kind === 'rally_allies') {
      // A lone leader has nobody to command.
      if (allyCount < 2) continue;
    } else if (distance > ability.range) {
      continue;
    }
    if ((ability.kind === 'aimed_shot' || ability.kind === 'laser') && !hasLos) continue;
    if (ability.kind === 'laser' && activeLaserTelegraphs >= 2) continue;
    if (mob.ap < ability.apCost) continue;
    if ((mob.abilityCooldowns?.[ability.id] ?? 0) > 0) continue;
    return ability;
  }
  return null;
}

/**
 * Best hex from `reachable` to move to.
 * Preference order (spec 5e):
 *   1. has LOS to target and distanceToTarget <= weaponRange
 *   2. has LOS to target
 *   3. distanceToTarget <= weaponRange
 *   4. everything else
 * Inside a group: minimal distance, ties broken by hexKey.
 */
export function findBestMoveHex(params: {
  from: HexCoord;
  targetHex: HexCoord;
  reachable: Set<string>;
  obstacles: Obstacle[];
  occupiedHexes: HexCoord[];
  weaponRange: number;
  needsLos: boolean;
  mapWidth: number;
  mapHeight: number;
}): HexCoord | null {
  void params.from;
  void params.occupiedHexes;
  if (params.reachable.size === 0) return null;

  const scored = [...params.reachable].sort().map((key) => {
    const [q, r] = key.split(',').map(Number);
    const hex = { q, r };
    const distanceToTarget = hexDistance(hex, params.targetHex);
    const hasLosToTarget = hasLineOfSight({
      from: hex,
      to: params.targetHex,
      obstacles: params.obstacles,
      mapWidth: params.mapWidth,
      mapHeight: params.mapHeight,
    });
    return { hex, key, distanceToTarget, hasLosToTarget };
  });

  if (!params.needsLos) {
    // Melee: LOS does not matter, closest hex wins.
    const best = scored.reduce((a, b) =>
      a.distanceToTarget < b.distanceToTarget ||
      (a.distanceToTarget === b.distanceToTarget && a.key < b.key)
        ? a
        : b,
    );
    return best.hex;
  }

  const groupIndex = (s: (typeof scored)[number]): number => {
    const inRange = s.distanceToTarget <= params.weaponRange;
    if (s.hasLosToTarget && inRange) return 0;
    if (s.hasLosToTarget) return 1;
    if (inRange) return 2;
    return 3;
  };

  let best: (typeof scored)[number] | null = null;
  let bestGroup = Number.POSITIVE_INFINITY;
  for (const s of scored) {
    const group = groupIndex(s);
    if (
      best === null ||
      group < bestGroup ||
      (group === bestGroup &&
        (s.distanceToTarget < best.distanceToTarget ||
          (s.distanceToTarget === best.distanceToTarget && s.key < best.key)))
    ) {
      best = s;
      bestGroup = group;
    }
  }
  return best ? best.hex : null;
}

// One step along the BFS-shortest walkable path from `from` to `goal`.
// A greedy nearest-neighbor step gets stuck at concave obstacles: when every
// forward neighbor is blocked or fails to reduce the distance, the mob idles
// or oscillates between two hexes. Searching the whole free graph cannot.
function firstStepToward(params: {
  from: HexCoord;
  goal: HexCoord;
  obstacles: Obstacle[];
  occupiedHexes: HexCoord[];
  mapWidth: number;
  mapHeight: number;
}): HexCoord | null {
  const { from, goal, obstacles, occupiedHexes, mapWidth, mapHeight } = params;
  const blocked = new Set(occupiedHexes.map((h) => hexKey(h)));
  for (const o of obstacles) {
    if (o.blocksMove) blocked.add(hexKey(o.hex));
  }
  const startKey = hexKey(from);
  const goalKey = hexKey(goal);
  if (startKey === goalKey) return null;
  // Parent map: hex key -> the key of the hex it was first reached from.
  // Sorted expansion keeps the chosen path deterministic.
  const parents = new Map<string, string | null>([[startKey, null]]);
  let frontier: HexCoord[] = [from];
  while (frontier.length > 0 && !parents.has(goalKey)) {
    const next: HexCoord[] = [];
    for (const hex of frontier.sort((a, b) => (hexKey(a) < hexKey(b) ? -1 : 1))) {
      const nbs = hexNeighbors(hex)
        .filter(
          (nb) =>
            inBounds(nb, mapWidth, mapHeight) && !blocked.has(hexKey(nb)),
        )
        .sort((a, b) => (hexKey(a) < hexKey(b) ? -1 : 1));
      for (const nb of nbs) {
        const key = hexKey(nb);
        if (parents.has(key)) continue;
        parents.set(key, hexKey(hex));
        next.push(nb);
      }
    }
    frontier = next;
  }
  if (!parents.has(goalKey)) return null;
  // Walk back from the goal to the neighbor of `from`; that neighbor is the step.
  let key = goalKey;
  while (parents.get(key) !== startKey) {
    const parent = parents.get(key);
    if (parent === null || parent === undefined) return null;
    key = parent;
  }
  const [q, r] = key.split(',').map(Number);
  return { q, r };
}

/**
 * Decision for one mob action (move / shoot / flee / wait).
 * The decision does not mutate the state; runEnemyTurn applies it.
 */
export function decideMobAction(params: {
  mob: Participant;
  state: BattleState;
  items: Item[];
  mobs: Mob[];
  config: BattleConfig;
  rng: () => number;
  // v0.21: friendly NPCs target the enemy side, hostile mobs the player side.
  targetSide?: 'player' | 'enemy';
}): MobDecision {
  const { mob, state, mobs, config, rng, items } = params;
  const targetSide = params.targetSide ?? 'player';
  const ownSide = sideOf(mob);
  if (mob.hp <= 0) return { type: 'wait' };

  const def = mobDefOf(mob, mobs);
  if (!def) return { type: 'wait' };

  const profile = config.ai[def.ai];
  const moveCost = mobMoveAp(def, mob);
  const attackCost = mobAttackAp(def);
  const weaponRange = Math.max(
    1,
    Math.floor(def.attack.range * effectMinMultiplier(mob.effects, 'rangeMultiplier')),
  );
  const mapWidth = state.map.width;
  const mapHeight = state.map.height;
  const obstacles = state.map.obstacles;
  const occupiedHexes = state.participants
    .filter((p) => p.hp > 0 && p.id !== mob.id)
    .map((p) => p.hex);

  const enemies = state.participants.filter(
    (p) => p.hp > 0 && sideOf(p) === targetSide,
  );
  if (enemies.length === 0) return { type: 'wait' };
  const player = enemies.reduce((nearest, p) =>
    hexDistance(mob.hex, p.hex) < hexDistance(mob.hex, nearest.hex) ? p : nearest,
  );

  // v1.07: every robot uses its laser as its ranged weapon. While the full
  // beam is on cooldown it falls back to a short direct beam.
  const laserAbility = (def.abilities ?? []).find((ability) => ability.kind === 'laser') ?? null;
  const laserShortRange = laserAbility
    ? Math.max(1, laserAbility.shortRange ?? Math.min(weaponRange, 3))
    : 0;
  const laserCooldown = laserAbility
    ? mob.abilityCooldowns?.[laserAbility.id] ?? 0
    : 0;
  const reachRange = laserAbility
    ? laserCooldown > 0
      ? laserShortRange
      : Math.max(weaponRange, laserAbility.range)
    : weaponRange;
  const weaponItem =
    mob.equipment.weaponId
      ? items.find(
          (entry) => entry.type === 'weapon' && entry.id === mob.equipment.weaponId,
        )
      : undefined;
  const launcherMob = isLauncherItem(weaponItem);
  const isRanged = (weaponRange > 1 && !def.attack.melee) || Boolean(laserAbility);
  const hasLos = hasLineOfSight({
    from: mob.hex,
    to: player.hex,
    obstacles,
    mapWidth,
    mapHeight,
  });
  // v1.70: explosives can lob over rocks/crates even when normal LOS is blocked.
  // v1.99.4: thrown grenades arc over ANY cover (camper flusher); only rockets
  // keep the projectile rule (low obstacles yes, walls no).
  const hasExplosiveLob = launcherMob
    ? hasProjectilePath({
        from: mob.hex,
        to: player.hex,
        obstacles,
        mapWidth,
        mapHeight,
      })
    : true;
  const distance = hexDistance(mob.hex, player.hex);

  const hpPct = (mob.hp / mob.hpMax) * 100;

  // 1. A ready role ability takes priority over a normal attack. The engine
  // queues it as a telegraphed action and resolves it on the next turn.
  const wounded = state.participants.filter(
    (p) => p.kind === 'mob' && p.hp > 0 && p.hp < p.hpMax && sideOf(p) === ownSide,
  );
  const healTarget = wounded.length > 0
    ? wounded.reduce((best, p) =>
        p.hp / p.hpMax < best.hp / best.hpMax ? p : best,
      )
    : null;
  const allyCount = state.participants.filter(
    (p) => p.kind === 'mob' && p.hp > 0 && sideOf(p) === ownSide,
  ).length;
  const activeLaserTelegraphs = state.participants.filter(
    (p) =>
      p.kind === 'mob' &&
      p.hp > 0 &&
      p.id !== mob.id &&
      sideOf(p) === ownSide &&
      p.pendingAbility?.shape === 'line',
  ).length;
  const ability = chooseMobAbility({
    mob,
    def,
    distance,
    hasLos,
    hpPct,
    healTarget,
    allyCount,
    activeLaserTelegraphs,
  });
  if (ability) {
    const target = ability.kind === 'heal_allies' && healTarget
      ? healTarget
      : ability.kind === 'rally_allies'
        ? mob
        : player;
    if (ability.kind === 'laser' || ability.kind === 'aimed_shot') {
      // Aimed shots use a full-range line: the telegraph and the hit area cover
      // every hex from the shooter to the end of the shot, not just the target.
      const linePath = buildLaserPath({
        from: mob.hex,
        to: target.hex,
        range: ability.range,
        width: ability.kind === 'laser' ? ability.width : 0,
        pierce: ability.kind === 'aimed_shot' ? true : ability.pierce,
        obstacles,
        mapWidth,
        mapHeight,
      });
      if (linePath.axis.length > 0) {
        return {
          type: 'telegraph',
          abilityId: ability.id,
          targetId: target.id,
          targetHex: { ...target.hex },
          shape: 'line',
          path: linePath.path,
          axis: linePath.axis,
          width: ability.kind === 'laser' ? ability.width : 0,
        };
      }
    } else {
      return {
        type: 'telegraph',
        abilityId: ability.id,
        targetId: target.id,
        targetHex: { ...target.hex },
      };
    }
  }

  // v0.65: generated human NPCs spend one carried medkit when badly hurt.
  // The item is their own supply, not the faction's strategic stockpile.
  if (
    (mob.medkitCharges ?? 0) > 0 &&
    hpPct <= 40 &&
    mob.ap >= (config.apCosts?.useItem ?? 8)
  ) {
    return { type: 'heal' };
  }

  // v1.66: NPC explosives are tactical telegraphs, not an opening volley.
  // Round 1 is reserved for positioning/normal attacks; after that a side may
  // keep at most one active explosive telegraph in flight and each seller has
  // a cooldown between throws/shots.
  if (
    state.round >= MOB_EXPLOSIVE_MIN_ROUND &&
    mob.munitions &&
    hasExplosiveLob &&
    distance >= MOB_EXPLOSIVE_MIN_DISTANCE &&
    pendingAbilitiesOf(mob).length === 0
  ) {
    const activeExplosive = state.participants.filter(
      (p) =>
        p.kind === 'mob' &&
        p.hp > 0 &&
        p.id !== mob.id &&
        sideOf(p) === ownSide &&
        pendingAbilitiesOf(p).some((pending) => pending.explosive === true),
    ).length;
    if (activeExplosive < MOB_EXPLOSIVE_MAX_ACTIVE_PER_SIDE) {
      // v1.72: never aim an explosive where a teammate stands in the blast.
      // The engine no longer filters teammates out of explosions, so the AI
      // has to choose a clean landing area or skip explosives this turn.
      const explosiveOk = (center: HexCoord, radius: number): boolean =>
        !blastHitsAllies(state, mob, center, radius);
      /** @param {HexCoord} firstHex @param {number} range */
      const spreadHex = (firstHex: HexCoord, range: number): HexCoord | null => {
        const candidates = hexNeighbors(firstHex).filter(
          (nb) =>
            nb.q >= 0 &&
            nb.r >= 0 &&
            nb.q < mapWidth &&
            nb.r < mapHeight &&
            hexDistance(mob.hex, nb) <= range &&
            (nb.q !== firstHex.q || nb.r !== firstHex.r) &&
            // v1.72: the second blast must not catch a teammate either.
            explosiveOk(nb, MOB_EXPLOSIVE_RADIUS) &&
            hasThrowPath({
              from: mob.hex,
              to: nb,
              obstacles,
              mapWidth,
              mapHeight,
            }),
        );
        if (candidates.length === 0) return null;
        return (
          [...candidates].sort(
            (a, b) =>
              hexDistance(mob.hex, b) - hexDistance(mob.hex, a) ||
              hexKey(a).localeCompare(hexKey(b)),
          )[0] ?? null
        );
      };
      const infinite = mob.munitions.infinite === true;
      const targetHex = { ...player.hex };
      const targetClear = explosiveOk(targetHex, MOB_EXPLOSIVE_RADIUS);

      // Double rocket plan: shot + reload + shot (one rocket per tube).
      if (
        targetClear &&
        launcherMob &&
        weaponItem &&
        weaponItem.type === 'weapon' &&
        (infinite || mob.munitions.rockets > 0) &&
        (mob.abilityCooldowns?.mob_rocket ?? 0) <= 0
      ) {
        const range = Math.max(1, weaponItem.range ?? 1);
        const shotCost = mobExplosiveActionCost('rocket', weaponItem, config, attackCost);
        if (distance <= range && mob.ap >= shotCost) {
          const doubleCost = shotCost * 2 + mobRocketReloadCost(config);
          const canDoubleAmmo = infinite || mob.munitions.rockets >= 2;
          const secondHex =
            canDoubleAmmo && mob.ap >= doubleCost ? spreadHex(targetHex, range) : null;
          return {
            type: 'explosive',
            source: 'rocket',
            itemId: weaponItem.id,
            targetId: player.id,
            targetHex,
            ...(secondHex
              ? { second: { itemId: weaponItem.id, targetHex: secondHex } }
              : {}),
          };
        }
      }

      // Throwable plan: single or double when there are at least two charges
      // and enough AP (each throw uses its own apCost).
      if (targetClear && (mob.abilityCooldowns?.mob_throw ?? 0) <= 0) {
        const entries: Array<{ item: Item & { type: 'throwable' }; available: number }> = [];
        for (const [itemId, qty] of Object.entries(mob.munitions.throwables ?? {})) {
          if (qty <= 0) continue;
          const throwItem = items.find(
            (entry) => entry.type === 'throwable' && entry.id === itemId,
          );
          if (!throwItem || throwItem.type !== 'throwable') continue;
          // v1.70: holographic barrier deployables are player-only.
          if (throwItem.barrier) continue;
          if (distance > Math.max(1, throwItem.range ?? 1)) continue;
          entries.push({ item: throwItem, available: infinite ? 2 : qty });
        }
        /** @type {{ first: { item: Item & { type: 'throwable' } }; second?: { item: Item & { type: 'throwable' } }; targetHex: HexCoord; secondHex?: HexCoord } | null} */
        let single = null;
        /** @type {{ first: { item: Item & { type: 'throwable' } }; second: { item: Item & { type: 'throwable' } }; targetHex: HexCoord; secondHex: HexCoord } | null} */
        let double = null;
        for (const first of entries) {
          const cost1 = mobExplosiveActionCost('throwable', first.item, config, attackCost);
          if (mob.ap < cost1) continue;
          if (!single) single = { first, targetHex };
          for (const second of entries) {
            const firstLeft = first === second ? first.available - 1 : first.available;
            if (firstLeft < 1) continue;
            if (second.available < (first === second ? 2 : 1)) continue;
            const cost2 = mobExplosiveActionCost('throwable', second.item, config, attackCost);
            if (mob.ap < cost1 + cost2) continue;
            const secondHex = spreadHex(targetHex, Math.max(1, second.item.range ?? 1));
            if (!secondHex) continue;
            double = { first, second, targetHex, secondHex };
            break;
          }
          if (double) break;
        }
        if (double) {
          return {
            type: 'explosive',
            source: 'throwable',
            itemId: double.first.item.id,
            targetId: player.id,
            targetHex,
            second: { itemId: double.second.item.id, targetHex: double.secondHex },
          };
        }
        if (single) {
          return {
            type: 'explosive',
            source: 'throwable',
            itemId: single.first.item.id,
            targetId: player.id,
            targetHex,
          };
        }
      }
    }
  }

  // 3. Ranged mobs try to keep the player out of melee range: step away and
  // still shoot, but only when the AP pool covers both actions. Without this
  // a marauder stands in melee and fires point-blank forever.
  if (
    isRanged &&
    profile.approach &&
    distance < reachRange &&
    mob.ap >= moveCost + attackCost
  ) {
    const retreat = findRetreatStep({
      from: mob.hex,
      targetHex: player.hex,
      distance,
      weaponRange: reachRange,
      obstacles,
      occupiedHexes,
      mapWidth,
      mapHeight,
    });
    if (retreat) return { type: 'move', to: retreat };
  }

  // v1.07: a robot whose full laser beam is not being telegraphed fires a
  // short direct beam when the target is close and in LOS, or closes in.
  if (laserAbility) {
    if (distance <= laserShortRange && hasLos) {
      if (mob.ap < attackCost) {
        if (profile.approach && distance < laserShortRange && mob.ap >= moveCost) {
          const retreat = findRetreatStep({
            from: mob.hex,
            targetHex: player.hex,
            distance,
            weaponRange: reachRange,
            obstacles,
            occupiedHexes,
            mapWidth,
            mapHeight,
          });
          if (retreat) return { type: 'move', to: retreat };
        }
        return { type: 'wait' };
      }
      return {
        type: 'shoot',
        targetId: player.id,
        zone: chooseNpcAimZone(rng),
        maxRange: laserShortRange,
        damageMult: laserAbility.shortDamageMult,
        laserShort: true,
      };
    }
  }

  // 3. Normal behaviour: shoot if already in range with LOS (melee needs no LOS).
  // Launcher owners never fire a direct shot: their damage is telegraphed.
  if (!laserAbility && !launcherMob && distance <= reachRange && (!isRanged || hasLos)) {
    if (mob.ap < attackCost) {
      // v0.44: no AP left to fire, but a ranged unit can still spend the
      // remainder on opening the distance instead of idling in melee.
      if (
        isRanged &&
        profile.approach &&
        distance < reachRange &&
        mob.ap >= moveCost
      ) {
        const retreat = findRetreatStep({
          from: mob.hex,
          targetHex: player.hex,
          distance,
          weaponRange: reachRange,
          obstacles,
          occupiedHexes,
          mapWidth,
          mapHeight,
        });
        if (retreat) return { type: 'move', to: retreat };
      }
      return { type: 'wait' };
    }
    return { type: 'shoot', targetId: player.id, zone: chooseNpcAimZone(rng) };
  }

  // 3. In range but no LOS: step to a neighbouring hex that opens the shot.
  if (distance <= reachRange && isRanged && !hasLos) {
    if (mob.ap < moveCost) return { type: 'wait' };
    const losStep = findLosStep({
      from: mob.hex,
      targetHex: player.hex,
      obstacles,
      occupiedHexes,
      mapWidth,
      mapHeight,
      weaponRange: reachRange,
    });
    return losStep ? { type: 'move', to: losStep } : { type: 'wait' };
  }

  // 4. Approach the player. The guard profile never advances: it holds its
  // ground and shoots whatever walks into range (v1.93, activity allies).
  if (!profile.approach) return { type: 'wait' };
  if (mob.ap < moveCost) return { type: 'wait' };
  const reachable = reachableHexes({
    from: mob.hex,
    maxSteps: Math.floor(mob.ap / moveCost),
    obstacles,
    occupiedHexes,
    mapWidth,
    mapHeight,
  });
  if (reachable.size === 0) return { type: 'wait' };
  if (def.ai === 'pack' && !isRanged) {
    const flank = findPackFlankStep({
      from: mob.hex,
      targetHex: player.hex,
      reachable,
      obstacles,
      occupiedHexes,
      allies: state.participants
        .filter(
          (p) =>
            p.kind === 'mob' &&
            p.hp > 0 &&
            p.id !== mob.id &&
            sideOf(p) === ownSide,
        )
        .map((p) => p.hex),
      mapWidth,
      mapHeight,
    });
    if (flank) return { type: 'move', to: flank };
  }
  const goal = findBestMoveHex({
    from: mob.hex,
    targetHex: player.hex,
    reachable,
    obstacles,
    occupiedHexes,
    weaponRange: reachRange,
    needsLos: isRanged,
    mapWidth,
    mapHeight,
  });
  if (!goal) return { type: 'wait' };
  const step = firstStepToward({
    from: mob.hex,
    goal,
    obstacles,
    occupiedHexes,
    mapWidth,
    mapHeight,
  });
  return step ? { type: 'move', to: step } : { type: 'wait' };
}

/**
 * Pack movement: prefer a free hex adjacent to the target that is as far as
 * possible from the other pack members, so animals surround instead of queueing.
 * Returns the first step toward that hex; null means normal approach is better.
 */
function findPackFlankStep(params: {
  from: HexCoord;
  targetHex: HexCoord;
  reachable: Set<string>;
  obstacles: Obstacle[];
  occupiedHexes: HexCoord[];
  allies: HexCoord[];
  mapWidth: number;
  mapHeight: number;
}): HexCoord | null {
  const { from, targetHex, reachable, obstacles, occupiedHexes, allies, mapWidth, mapHeight } = params;
  const occupied = new Set(occupiedHexes.map(hexKey));
  let best: HexCoord | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  let bestKey = '';
  for (const key of [...reachable].sort()) {
    const [q, r] = key.split(',').map(Number);
    const hex = { q, r };
    if (hexDistance(hex, targetHex) !== 1 || occupied.has(key)) continue;
    const allyDistance = allies.length > 0
      ? Math.min(...allies.map((ally) => hexDistance(hex, ally)))
      : 6;
    // Farther from allies wins; among equal spreads, prefer the nearer step.
    const score = allyDistance * 10 - hexDistance(from, hex);
    if (score > bestScore || (score === bestScore && key < bestKey)) {
      best = hex;
      bestScore = score;
      bestKey = key;
    }
  }
  if (!best) return null;
  return firstStepToward({
    from,
    goal: best,
    obstacles,
    occupiedHexes,
    mapWidth,
    mapHeight,
  });
}

/**
 * Neighbouring hex that increases the distance to the target while keeping
 * LOS and staying inside weapon range. Prefers the farthest such hex; ties
 * are broken by hexKey so the decision is deterministic.
 */
function findRetreatStep(params: {
  from: HexCoord;
  targetHex: HexCoord;
  distance: number;
  weaponRange: number;
  obstacles: Obstacle[];
  occupiedHexes: HexCoord[];
  mapWidth: number;
  mapHeight: number;
}): HexCoord | null {
  const {
    from,
    targetHex,
    distance,
    weaponRange,
    obstacles,
    occupiedHexes,
    mapWidth,
    mapHeight,
  } = params;
  const occupied = new Set(occupiedHexes.map(hexKey));
  let best: HexCoord | null = null;
  let bestDistance = distance;
  for (const nb of hexNeighbors(from)) {
    if (nb.q < 0 || nb.q >= mapWidth || nb.r < 0 || nb.r >= mapHeight) continue;
    if (obstacles.some((o) => o.blocksMove && o.hex.q === nb.q && o.hex.r === nb.r)) continue;
    if (occupied.has(hexKey(nb))) continue;
    const nextDistance = hexDistance(nb, targetHex);
    if (nextDistance <= bestDistance || nextDistance > weaponRange) continue;
    const los = hasLineOfSight({
      from: nb,
      to: targetHex,
      obstacles,
      mapWidth,
      mapHeight,
    });
    if (!los) continue;
    best = nb;
    bestDistance = nextDistance;
  }
  return best;
}

// Neighbouring hex that opens LOS to the target, preferring hexes in range.
function findLosStep(params: {
  from: HexCoord;
  targetHex: HexCoord;
  obstacles: Obstacle[];
  occupiedHexes: HexCoord[];
  mapWidth: number;
  mapHeight: number;
  weaponRange: number;
}): HexCoord | null {
  const { from, targetHex, obstacles, occupiedHexes, mapWidth, mapHeight, weaponRange } = params;
  const occupied = new Set(occupiedHexes.map((h) => hexKey(h)));
  let best: HexCoord | null = null;
  let bestScore: [number, number, string] | null = null;
  for (const nb of hexNeighbors(from)) {
    if (nb.q < 0 || nb.q >= mapWidth || nb.r < 0 || nb.r >= mapHeight) continue;
    if (obstacles.some((o) => o.blocksMove && o.hex.q === nb.q && o.hex.r === nb.r)) continue;
    const key = hexKey(nb);
    if (occupied.has(key)) continue;
    const los = hasLineOfSight({
      from: nb,
      to: targetHex,
      obstacles,
      mapWidth,
      mapHeight,
    });
    if (!los) continue;
    const distance = hexDistance(nb, targetHex);
    const score: [number, number, string] = [distance <= weaponRange ? 0 : 1, distance, key];
    if (
      bestScore === null ||
      score[0] < bestScore[0] ||
      (score[0] === bestScore[0] && score[1] < bestScore[1]) ||
      (score[0] === bestScore[0] && score[1] === bestScore[1] && score[2] < bestScore[2])
    ) {
      best = nb;
      bestScore = score;
    }
  }
  return best;
}
