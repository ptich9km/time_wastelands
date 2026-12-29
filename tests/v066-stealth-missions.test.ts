// v0.66: assassination missions are stealth approaches. Every battlefield is
// 1-2 hops from the office, enemies start unaware, show an aggro radius, and
// crouching halves that radius.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter } from '../server/db/character-repo';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { startBattle } from '../server/game/battle/service';
import { runEnemyTurn } from '../server/game/battle/engine';
import { alertStealthMobs } from '../server/game/battle/stealth';
import type { BattleState } from '../server/game/battle/state';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const MISSIONS = gameData.missions!.missions;

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
});

afterEach(() => {
  db.close();
});

function mission(id: string) {
  const found = MISSIONS.find((entry) => entry.id === id);
  if (!found) throw new Error(`unknown mission ${id}`);
  return found;
}

function startStealthMission(id = 'rescue_hostages'): BattleState {
  const character = createCharacter(db, {
    name: 'Тихоход',
    startLocationId: 'soviet_base',
    items: gameData.items.items,
    newGame: true,
  });
  const m = mission(id);
  const started = startBattle({
    db,
    gameData,
    character,
    mobIds: m.rooms[0].mobIds,
    lang: 'ru',
    maxMobs: 5,
    mission: {
      id: m.id,
      runId: 1,
      room: 0,
      locationId: m.battleLocationId,
    },
  });
  if (!started.ok) throw new Error(started.error);
  return started.state;
}

function playerOf(state: BattleState) {
  const player = state.participants.find((participant) => participant.kind === 'player');
  if (!player) throw new Error('no player');
  return player;
}

function enemyMobs(state: BattleState) {
  return state.participants.filter(
    (participant) =>
      participant.kind === 'mob' && (participant.side ?? 'enemy') === 'enemy',
  );
}

function enemyTurn(state: BattleState, rng: () => number = () => 0.5) {
  return runEnemyTurn({
    state,
    config: gameData.battleConfig,
    items: gameData.items.items,
    mobs: gameData.mobs.mobs,
    rng,
    lang: 'ru',
  }).newState;
}

describe('v0.66 mission deployment', () => {
  it('drops every operation 1-2 hops from its office, never in a city', () => {
    const locations = new Map(gameData.world.locations.map((entry) => [entry.id, entry]));
    const moves = new Map<string, string[]>();
    for (const location of gameData.world.locations) {
      moves.set(location.id, location.connections.map((connection) => connection.to));
    }
    const distance = (from: string, to: string): number => {
      const seen = new Set([from]);
      let frontier = [from];
      let hops = 0;
      while (frontier.length > 0) {
        hops += 1;
        const next: string[] = [];
        for (const id of frontier) {
          for (const target of moves.get(id) ?? []) {
            if (seen.has(target)) continue;
            if (target === to) return hops;
            seen.add(target);
            next.push(target);
          }
        }
        frontier = next;
      }
      return Infinity;
    };

    for (const m of MISSIONS) {
      const battlefield = locations.get(m.battleLocationId);
      expect(battlefield, m.id).toBeTruthy();
      expect(battlefield!.type, m.id).not.toBe('city');
      const hops = distance(m.officeLocationId, m.battleLocationId);
      expect(hops, m.id).toBeGreaterThanOrEqual(1);
      expect(hops, m.id).toBeLessThanOrEqual(2);
    }
  });
});

describe('v0.66 stealth aggro', () => {
  it('starts assassination enemies unaware with a visible aggro radius', () => {
    const state = startStealthMission();
    expect(state.context.missionStealth).toBe(true);
    expect(state.context.missionObjective).toBe('assassinate');
    const mobs = enemyMobs(state);
    expect(mobs.length).toBeGreaterThan(0);
    for (const mob of mobs) {
      expect(mob.aware).toBe(false);
      expect(mob.aggroRadius).toBeGreaterThanOrEqual(2);
      expect(mob.aggroRadiusCrouch).toBeLessThan(mob.aggroRadius!);
    }
  });

  it('applies the same stealth start to eliminate missions', () => {
    const state = startStealthMission('clear_ash_road');
    expect(state.context.missionStealth).toBe(true);
    expect(state.context.missionObjective ?? 'eliminate').toBe('eliminate');
    for (const mob of enemyMobs(state)) {
      expect(mob.aware).toBe(false);
      expect(mob.aggroRadius).toBeGreaterThanOrEqual(2);
    }
  });

  it('leaves survive missions as a straight defence', () => {
    const state = startStealthMission('caravan_escort');
    expect(state.context.missionObjective).toBe('survive');
    expect(state.context.missionStealth).toBeUndefined();
  });

  it('treats the early rat-clearing missions as stealth eliminations', () => {
    const rats = startStealthMission('clear_warehouse');
    expect(rats.context.missionObjective ?? 'eliminate').toBe('eliminate');
    expect(rats.context.missionStealth).toBe(true);
  });

  it('keeps distant enemies idle until the player enters their radius', () => {
    const state = startStealthMission();
    const player = playerOf(state);
    player.hex = { q: 0, r: 0 };
    state.map.obstacles = [];
    state.phase = 'enemy_turn';
    const after = enemyTurn(state);
    expect(playerOf(after).hp).toBe(playerOf(state).hp);
    for (const mob of enemyMobs(after)) expect(mob.aware).toBe(false);
  });

  it('spots a standing player and ignores the same distance while crouched', () => {
    const base = startStealthMission();
    const distance = (position: 'stand' | 'crouch') => {
      const state = structuredClone(base);
      const player = playerOf(state);
      const mob = enemyMobs(state)[0]!;
      mob.aggroRadius = 3;
      mob.aggroRadiusCrouch = 1;
      player.position = position;
      player.hex = { q: mob.hex.q + 2, r: mob.hex.r };
      state.map.obstacles = [];
      state.phase = 'enemy_turn';
      return enemyTurn(state, () => 0.99).participants.find(
        (participant) => participant.id === mob.id,
      )!.aware;
    };
    expect(distance('stand')).toBe(true);
    expect(distance('crouch')).toBe(false);
  });

  it('wakes the direct target and nearby guards with a loud shot', () => {
    const state = startStealthMission();
    const mobs = enemyMobs(state);
    const near = mobs[0]!;
    const far = mobs[1] ?? mobs[0]!;
    far.hex = { q: 0, r: 0 };
    far.aware = false;
    near.aware = false;
    alertStealthMobs({
      participants: state.participants,
      center: near.hex,
      targetId: near.id,
    });
    expect(near.aware).toBe(true);
    expect(far.aware).toBe(false);
  });

  it('v1.95: wakes guards around the victim even when the shooter is far away', () => {
    const state = startStealthMission();
    const mobs = enemyMobs(state);
    const victim = mobs[0]!;
    const guard = mobs[1]!;
    // The guard stands right next to the victim but far from the shooter:
    // before the fix only the victim woke, the guard slept on.
    victim.hex = { q: 0, r: 0 };
    guard.hex = { q: 2, r: 0 };
    const shooter = { q: 14, r: 0 };
    victim.aware = false;
    guard.aware = false;
    alertStealthMobs({
      participants: state.participants,
      center: shooter,
      targetId: victim.id,
    });
    expect(victim.aware).toBe(true);
    expect(guard.aware).toBe(true);
    // A guard outside the victim's noise radius stays asleep.
    const farGuard = mobs[2];
    if (farGuard) {
      farGuard.hex = { q: 8, r: 0 };
      farGuard.aware = false;
      alertStealthMobs({
        participants: state.participants,
        center: shooter,
        targetId: victim.id,
      });
      expect(farGuard.aware).toBe(false);
    }
  });
});

describe('v0.66 stealth test prerequisites', () => {
  it('the pinned mission is an assassination with a real target', () => {
    const m = mission('rescue_hostages');
    expect(m.objective?.type).toBe('assassinate');
    expect(m.objective?.targetMobId).toBeTruthy();
    expect(getCharacter(db)).toBeNull();
  });
});
