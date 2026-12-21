// Stage 10a / 10a-fix: balance simulation built on the real battle engine. Every fight
// runs a full turn cycle (move/shoot/endTurn + runEnemyTurn) on the 16x8 map,
// using the same configs as the live server. Warnings never fail the script.

import path from 'node:path';
import { loadGameData } from '../schemas/loader';
import { loadI18n, setI18n } from '../i18n';
import { openDb } from '../db';
import type Database from 'better-sqlite3';
import type { Item } from '../schemas/items';
import type { Mob } from '../schemas/mobs';
import type { Dungeon } from '../schemas/dungeons';
import type { Character } from '../game/entities/character';
import { createCharacter, getCharacter } from '../game/entities/character';
import { addItem, equipItem, getInventory } from '../db/inventory-repo';
import { updateCharacter } from '../db/character-repo';
import { getPerkBonuses, type PerkBonuses } from '../game/entities/perk';
import { buildBattleState } from '../game/battle/start';
import { applyAction, runEnemyTurn } from '../game/battle/engine';
import { hasLineOfSight } from '../game/battle/los';
import type { ApCosts } from '../schemas/battle_config';
import { hexDistance, hexKey, hexNeighbors } from '../game/battle/hex';
import type { Action } from '../game/battle/actions';
import type { BattleState, HexCoord } from '../game/battle/state';

const DATA_DIR = path.resolve('data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const config = gameData.battleConfig;
const items: Item[] = gameData.items.items;

// v0.2-B1c-fix: the reference build used by the old "with perks" simulation.
// It is legal only from level 6 (5 points), see LEGAL_PERK_BUILDS.
export const PERK_BUILD = [
  'tough_skin',
  'quick_hands',
  'sharp_eye',
  'iron_grip',
  'lucky_star',
] as const;

// v0.3: legal perk picks per level. Each build is a prefix that satisfies the
// level/stat requirements and fits into the cumulative perkPoints of the row.
export const LEGAL_PERK_BUILDS: Readonly<Record<number, readonly string[]>> = {
  1: [],
  2: ['quick_hands'],
  3: ['quick_hands', 'sharp_eye'],
  4: ['quick_hands', 'sharp_eye', 'iron_grip'],
  5: ['quick_hands', 'sharp_eye', 'iron_grip', 'duelist'],
  6: ['quick_hands', 'sharp_eye', 'iron_grip', 'duelist', 'tough_skin'],
  7: ['quick_hands', 'sharp_eye', 'iron_grip', 'duelist', 'tough_skin', 'lucky_star'],
  8: [
    'quick_hands',
    'sharp_eye',
    'iron_grip',
    'duelist',
    'tough_skin',
    'lucky_star',
    'thick_hide',
  ],
};

// v1.49: every playable character must be affordable from the real rules.
// Starting allocation (12) plus the level-up budget must be realisable, the
// stats must respect STAT_MAX, and HP/AP must match the END formula plus perks.
// Level-table rows are only a reference build (classic TZ values exceed both
// the free-point budget and the stat cap at high levels).
import { CREATION_POINTS, START_STATS, STAT_MAX, calcHpMax, calcApMax, type StatKey } from '../game/entities/character';
import { STAT_POINTS_PER_LEVEL } from '../game/battle/formulas';

export const SIM_STAT_KEYS: StatKey[] = ['str', 'agi', 'int', 'end', 'per', 'intel'];

/** Total stat points a real character owns at `level`. */
export function simStatBudget(level: number): number {
  return CREATION_POINTS + STAT_POINTS_PER_LEVEL * Math.max(0, level - 1);
}

/** Deterministic legal stat allocation inside the real budget and STAT_MAX. */
export function simStatBuild(level: number): Record<StatKey, number> {
  const stats: Record<StatKey, number> = { ...START_STATS };
  let remaining = simStatBudget(level) - CREATION_POINTS;
  // Cycle through all stats, then put leftovers into STR/END for late game.
  const order: StatKey[] = ['str', 'agi', 'end', 'per', 'int', 'intel'];
  let index = 0;
  let guard = 0;
  while (remaining > 0 && guard < 10000) {
    guard += 1;
    const key = order[index % order.length]!;
    index += 1;
    if (stats[key] >= STAT_MAX) continue;
    stats[key] += 1;
    remaining -= 1;
  }
  return stats;
}

/**
 * Level-appropriate starter gear; requirements are checked by equipItem.
 * v1.57: the sim now equips one full five-piece armor set (the same set bonuses
 * as a real player), not a single vest, and picks a melee weapon the stat
 * build can actually wield.
 */
function armorSetForLevel(level: number): string {
  if (level >= 21) return 'prototype';
  if (level >= 18) return 'centurion';
  if (level >= 15) return 'raider';
  if (level >= 12) return 'operator';
  if (level >= 9) return 'soldier';
  if (level >= 6) return 'caravaner';
  if (level >= 3) return 'nomad';
  return 'drifter';
}

function gearForLevel(level: number, stats: Record<StatKey, number>): string[] {
  const weapon =
    level >= 16 && stats.agi >= 8
      ? 'katana'
      : level >= 4 && stats.str >= 7
        ? 'fire_axe'
        : 'rusty_pipe';
  const setId = armorSetForLevel(level);
  const set = gameData.armorSets?.sets.find((entry) => entry.id === setId);
  if (!set) throw new Error(`sim: armor set ${setId} not found`);
  return [weapon, ...set.items];
}

export function makeFighter(db: Database.Database, level = 1): Character {
  const character = createCharacter(db, {
    name: 'Симулятор',
    startLocationId: gameData.world.startLocationId,
    items,
  });
  if (level > 1) {
    const row = gameData.levelTable.levels.find((l) => l.level === level);
    if (!row) throw new Error(`sim: no level_table row for level ${level}`);
    const stats = simStatBuild(level);
    updateCharacter(db, {
      id: character.id,
      level,
      str: stats.str,
      agi: stats.agi,
      int: stats.int,
      end: stats.end,
      per: stats.per,
      intel: stats.intel,
      hp_max: calcHpMax(stats.end),
      hp_current: calcHpMax(stats.end),
      ap_max: calcApMax(stats.end),
      perk_points: row.perkPoints,
      stat_points: 0,
    });
  }
  const current = getCharacter(db)!;
  const stats = {
    str: current.str,
    agi: current.agi,
    int: current.int,
    end: current.end,
    per: current.per,
    intel: current.intel,
  };
  for (const id of gearForLevel(level, stats)) {
    let row = getInventory(db).find((r) => r.itemId === id && r.equippedSlot === null);
    if (!row) row = addItem(db, id, 1, null, [], true);
    const equipped = equipItem(db, getCharacter(db)!, row.id, {
      items: gameData.items,
      armorSets: gameData.armorSets,
    });
    if (!equipped.ok) throw new Error(`sim: cannot equip ${id}: ${equipped.error}`);
  }
  return getCharacter(db)!;
}

/**
 * Grants the perk build to the sim fighter without going through the level-up
 * rules (the sim character is level 1). Flat HP/AP are written into the same
 * character row the battle reads; the rest is passed as engine bonuses.
 */
export function applyPerkBuild(
  db: Database.Database,
  fighter: Character,
  perkIds: readonly string[],
): { fighter: Character; bonuses: PerkBonuses } {
  const insert = db.prepare(
    'INSERT OR IGNORE INTO character_perks (character_id, perk_id) VALUES (?, ?)',
  );
  for (const id of perkIds) insert.run(fighter.id, id);

  const bonuses = getPerkBonuses([...perkIds], gameData.perks.perks);
  const hpMax = fighter.hp_max + bonuses.maxHpFlat;
  const updated = updateCharacter(db, {
    id: fighter.id,
    hp_max: hpMax,
    hp_current: hpMax,
    ap_max: fighter.ap_max + bonuses.apFlat,
  })!;
  return { fighter: updated, bonuses };
}

function resetFighter(db: Database.Database, fighter: Character): void {
  updateCharacter(db, {
    id: fighter.id,
    hp_current: fighter.hp_max,
    hp_max: fighter.hp_max,
    ap_max: fighter.ap_max,
    level: fighter.level,
    str: fighter.str,
    agi: fighter.agi,
    int: fighter.int,
    end: fighter.end,
    per: fighter.per,
    intel: fighter.intel,
  });
}

function playerOf(state: BattleState) {
  const player = state.participants.find((p) => p.kind === 'player');
  if (!player) throw new Error('sim: no player');
  return player;
}

function playerWeapon(state: BattleState) {
  const player = playerOf(state);
  const weapon = items.find((i) => i.id === player.equipment.weaponId);
  return weapon?.type === 'weapon' ? weapon : undefined;
}

function shootCostKey(category: NonNullable<ReturnType<typeof playerWeapon>>['weaponCategory']): keyof ApCosts {
  switch (category) {
    case 'medium': return 'shootMedium';
    case 'heavy': return 'shootHeavy';
    case 'sniper': return 'shootSniper';
    case 'light': return 'shootLight';
    case 'energy': return 'shootEnergy';
    case 'flare': return 'shootFlare';
    default: return 'shootMelee';
  }
}

/** A simple but legal player policy: shoot when possible, otherwise step closer. */
function chooseAction(state: BattleState): Action {
  const player = playerOf(state);
  const targets = state.participants.filter((p) => p.kind === 'mob' && p.hp > 0);
  if (targets.length === 0) return { type: 'endTurn' };
  const target = targets.reduce((best, p) =>
    hexDistance(player.hex, p.hex) < hexDistance(player.hex, best.hex) ? p : best,
  );
  const distance = hexDistance(player.hex, target.hex);
  const weapon = playerWeapon(state);
  const range = weapon?.range ?? 1;
  const attackCost = weapon
    ? config.apCosts[shootCostKey(weapon.weaponCategory)]
    : config.apCosts.shootMelee;

  const hasMagazine = weapon?.type === 'weapon' && weapon.charges !== undefined;
  if (
    hasMagazine &&
    (player.weaponCharges ?? 0) <= 0 &&
    (player.ammoReserve ?? 0) > 0
  ) {
    return { type: 'reload' };
  }

  if (distance <= range) {
    // Melee does not need LOS (the engine follows the same rule); requiring it
    // here made the policy stall next to a wall in earlier runs.
    const los =
      range > 1
        ? hasLineOfSight({
            from: player.hex,
            to: target.hex,
            obstacles: state.map.obstacles,
            mapWidth: state.map.width,
            mapHeight: state.map.height,
          })
        : true;
    if (los) return { type: 'shoot', targetId: target.id, zone: 'torso' };
  }

  const occupied = state.participants
    .filter((p) => p.hp > 0 && p.id !== player.id)
    .map((p) => p.hex);
  const step = stepTowardRange({
    from: player.hex,
    targetHex: target.hex,
    range,
    obstacles: state.map.obstacles,
    occupiedHexes: occupied,
    mapWidth: state.map.width,
    mapHeight: state.map.height,
  });
  // Keep enough AP for the attack after the step; otherwise end the turn and
  // let the AP refill instead of walking into a free enemy round.
  if (step && player.ap >= config.apCosts.moveStand + attackCost) {
    return { type: 'move', to: step };
  }
  return { type: 'endTurn' };
}

/**
 * First step of a BFS path to any hex that can attack the target. The old
 * one-step greedy policy stalled behind walls and produced 200-round fights.
 */
function stepTowardRange(params: {
  from: HexCoord;
  targetHex: HexCoord;
  range: number;
  obstacles: BattleState['map']['obstacles'];
  occupiedHexes: HexCoord[];
  mapWidth: number;
  mapHeight: number;
}): HexCoord | null {
  const { from, targetHex, range, obstacles, occupiedHexes, mapWidth, mapHeight } = params;
  const occupied = new Set(occupiedHexes.map(hexKey));
  const startKey = hexKey(from);
  const parent = new Map<string, HexCoord>();
  const visited = new Set<string>([startKey]);
  const queue: HexCoord[] = [from];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (hexKey(current) !== startKey) {
      const inRange = hexDistance(current, targetHex) <= range;
      const los =
        range > 1
          ? hasLineOfSight({
              from: current,
              to: targetHex,
              obstacles,
              mapWidth,
              mapHeight,
            })
          : true;
      if (inRange && los) {
        let node = current;
        let back = parent.get(hexKey(node));
        while (back && hexKey(back) !== startKey) {
          node = back;
          back = parent.get(hexKey(node));
        }
        return node;
      }
    }

    for (const next of hexNeighbors(current)) {
      if (next.q < 0 || next.q >= mapWidth || next.r < 0 || next.r >= mapHeight) continue;
      const key = hexKey(next);
      if (visited.has(key) || occupied.has(key)) continue;
      if (obstacles.some((o) => o.blocksMove && o.hex.q === next.q && o.hex.r === next.r)) {
        continue;
      }
      visited.add(key);
      parent.set(key, current);
      queue.push(next);
    }
  }
  return null;
}

export interface SimResult {
  wins: number;
  rounds: number[];
}

export interface DungeonSimResult {
  wins: number;
  rooms: number[];
  rounds: number[];
}

function resolveMobs(mobIds: string[]): Mob[] {
  return mobIds.map((id) => {
    const mob = gameData.mobs.mobs.find((m) => m.id === id);
    if (!mob) throw new Error(`sim: mob ${id} not found`);
    return mob;
  });
}

/** Runs one full battle against the current character row. */
function runBattle(
  db: Database.Database,
  mobs: Mob[],
  playerBonuses?: PerkBonuses,
): BattleState {
  let state = buildBattleState(
    db,
    gameData.world,
    getCharacter(db)!,
    mobs,
    'ru',
    items,
    mobs.map(() => false),
    config,
    playerBonuses?.initiativeBonusFlat ?? 0,
    [],
    undefined,
    undefined,
    undefined,
    gameData.armorSets,
  );

  // 200 actions is a generous guard against a stalled fight; normal fights
  // finish in well under 30 engine actions.
  for (let guard = 0; guard < 200 && state.status === 'active'; guard++) {
    const player = playerOf(state);
    const action: Action = player.ap <= 0 ? { type: 'endTurn' } : chooseAction(state);
    let applied: Action = action;
    const step = applyAction({
      state,
      action,
      config,
      items,
      mobs,
      rng: Math.random,
      lang: 'ru',
      playerBonuses,
    });
    if (!step.ok) {
      const fallback = applyAction({
        state,
        action: { type: 'endTurn' },
        config,
        items,
        mobs,
        rng: Math.random,
        lang: 'ru',
        playerBonuses,
      });
      if (!fallback.ok) break;
      state = fallback.newState;
      applied = { type: 'endTurn' };
    } else {
      state = step.newState;
    }
    if (applied.type === 'endTurn' && state.status === 'active') {
      state = runEnemyTurn({
        state,
        config,
        items,
        mobs,
        rng: Math.random,
        lang: 'ru',
        playerBonuses,
      }).newState;
    }
  }
  return state;
}

export function simulate(
  db: Database.Database,
  fighter: Character,
  mobIds: string[],
  battles: number,
  playerBonuses?: PerkBonuses,
): SimResult {
  const mobs = resolveMobs(mobIds);
  const result: SimResult = { wins: 0, rounds: [] };
  for (let b = 0; b < battles; b++) {
    resetFighter(db, fighter);
    const state = runBattle(db, mobs, playerBonuses);
    if (state.status === 'victory') result.wins += 1;
    result.rounds.push(state.round);
  }
  return result;
}

/**
 * Runs every room of a dungeon back to back without out-of-battle healing.
 * HP carries over, AP and the heal cap reset per room like a real battle.
 */
export function simulateDungeon(
  db: Database.Database,
  fighter: Character,
  dungeon: Dungeon,
  battles: number,
  playerBonuses?: PerkBonuses,
): DungeonSimResult {
  const result: DungeonSimResult = { wins: 0, rooms: [], rounds: [] };
  for (let b = 0; b < battles; b++) {
    resetFighter(db, fighter);
    let roomsCleared = 0;
    let totalRounds = 0;
    let survived = true;
    for (const room of dungeon.rooms) {
      const state = runBattle(db, resolveMobs(room.mobIds), playerBonuses);
      totalRounds += state.round;
      const player = playerOf(state);
      updateCharacter(db, {
        id: fighter.id,
        // The persisted row cap excludes temporary armor-set HP bonuses, so
        // clamp the carried effective HP to the base maximum.
        hp_current: Math.min(fighter.hp_max, Math.max(0, player.hp)),
      });
      if (state.status !== 'victory') {
        survived = false;
        break;
      }
      roomsCleared += 1;
    }
    if (survived) result.wins += 1;
    result.rooms.push(roomsCleared);
    result.rounds.push(totalRounds);
  }
  return result;
}

function report(
  label: string,
  mobIds: string[],
  expected: string,
  check: (winrate: number) => boolean,
  perkIds: readonly string[] = [],
  level = 1,
) {
  // Full engine cycles are much heavier than formula-only rolls; 1000 fights
  // keeps the run interactive (override with SIM_BATTLES for a longer soak).
  const battles = Math.max(1, Number(process.env.SIM_BATTLES ?? 1000));
  const db = openDb(':memory:');
  let fighter = makeFighter(db, level);
  let bonuses: PerkBonuses | undefined;
  if (perkIds.length > 0) {
    const applied = applyPerkBuild(db, fighter, perkIds);
    fighter = applied.fighter;
    bonuses = applied.bonuses;
  }
  const r = simulate(db, fighter, mobIds, battles, bonuses);
  db.close();
  const winrate = (r.wins / battles) * 100;
  const avgRounds = r.rounds.reduce((s, x) => s + x, 0) / battles;
  console.log(
    `${label}: winrate ${winrate.toFixed(1)}% (ожидание: ${expected}) | ` +
      `ср. длина боя ${avgRounds.toFixed(2)} раунда`,
  );
  if (!check(winrate)) {
    console.log(`⚠️  ПРЕДУПРЕЖДЕНИЕ: winrate ${winrate.toFixed(1)}% вне диапазона (${expected}) — тюнить data/config/battle.json`);
  }
  return { winrate, avgRounds };
}

function reportDungeon(dungeonId: string, level: number): void {
  const dungeon = gameData.dungeons.dungeons.find((d) => d.id === dungeonId);
  if (!dungeon) throw new Error(`sim: dungeon ${dungeonId} not found`);
  const battles = Math.max(1, Number(process.env.SIM_DUNGEONS ?? 200));
  const perkIds = LEGAL_PERK_BUILDS[level] ?? [];
  const db = openDb(':memory:');
  const fighter = makeFighter(db, level);
  const applied = applyPerkBuild(db, fighter, perkIds);
  const r = simulateDungeon(db, applied.fighter, dungeon, battles, applied.bonuses);
  db.close();
  const winrate = (r.wins / battles) * 100;
  const avgRooms = r.rooms.reduce((s, x) => s + x, 0) / battles;
  const avgRounds = r.rounds.reduce((s, x) => s + x, 0) / battles;
  console.log(
    `${dungeonId} @ ${level} ур. [${perkIds.length} перков]: ` +
      `полный забег ${winrate.toFixed(1)}% | комнат ${avgRooms.toFixed(2)}/${dungeon.rooms.length} | ` +
      `ср. ${avgRounds.toFixed(2)} раунда`,
  );
}

function main(): void {
  const r1 = report('1 ур. vs pipe_rat', ['pipe_rat'], '85–100%', (w) => w >= 85 && w <= 100);
  report('1 ур. vs 3 × pipe_rat', ['pipe_rat', 'pipe_rat', 'pipe_rat'], '50–85%', (w) => w >= 50 && w <= 85);
  report('1 ур. vs 5 × pipe_rat', Array(5).fill('pipe_rat'), '0–20%', (w) => w <= 20);
  report('1 ур. vs 8 × pipe_rat', Array(8).fill('pipe_rat'), '0–10%', (w) => w <= 10);
  report('1 ур. vs 12 × pipe_rat', Array(12).fill('pipe_rat'), '0%', (w) => w === 0);
  report('1 ур. vs 16 × pipe_rat', Array(16).fill('pipe_rat'), '0%', (w) => w === 0);
  report('1 ур. vs rust_hulk (6 ур.)', ['rust_hulk'], '<= 20%', (w) => w <= 20);
  report('1 ур. vs marauder', ['marauder'], 'инфо', () => true);
  report('1 ур. vs 2 × marauder', ['marauder', 'marauder'], 'инфо', () => true);
  if (r1.avgRounds > 6) {
    console.log(`⚠️  ПРЕДУПРЕЖДЕНИЕ: средняя длина боя 1v1 = ${r1.avgRounds.toFixed(2)} > 6 раундов`);
  }

  // v0.3: compare the same level with and without the legal perk picks.
  console.log('\n— перки: база vs легальный набор на своём уровне —');
  const scenarios: Array<{ level: number; mobIds: string[]; label: string }> = [
    { level: 2, mobIds: ['marauder', 'pipe_rat'], label: '2 ур. vs marauder + rat' },
    { level: 2, mobIds: Array(4).fill('pipe_rat'), label: '2 ур. vs 4 × pipe_rat' },
    { level: 3, mobIds: Array(4).fill('marauder'), label: '3 ур. vs 4 × marauder' },
    { level: 5, mobIds: Array(6).fill('marauder'), label: '5 ур. vs 6 × marauder' },
    { level: 7, mobIds: Array(16).fill('marauder'), label: '7 ур. vs 16 × marauder' },
  ];
  for (const s of scenarios) {
    const perkIds = LEGAL_PERK_BUILDS[s.level] ?? [];
    const base = report(`${s.label} [база]`, s.mobIds, 'без рамок', () => true, [], s.level);
    const perked = report(
      `${s.label} [перки ${perkIds.length}]`,
      s.mobIds,
      'без рамок',
      () => true,
      perkIds,
      s.level,
    );
    console.log(
      `  Δ winrate: ${(perked.winrate - base.winrate).toFixed(1)} п.п. | ` +
        `Δ раунды: ${(perked.avgRounds - base.avgRounds).toFixed(2)}`,
    );
  }

  // v0.3: dungeon attrition — no healing between rooms.
  console.log('\n— подземелья: полный забег без лечения —');
  reportDungeon('institute_9_lab', 5);
  reportDungeon('institute_9_lab', 6);
  reportDungeon('waste_edge_pit', 4);
  reportDungeon('waste_edge_pit', 5);
}

// Importing this module from tests or scripts (sim-balance) must not run the
// default simulation; only a direct CLI run does.
import { pathToFileURL } from 'node:url';
if (!process.env.VITEST && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
