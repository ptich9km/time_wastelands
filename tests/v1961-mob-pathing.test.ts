// v1.96.1: mob approach movement must route around obstacles. The old greedy
// one-step approach idled or oscillated in front of concave obstacles; the
// BFS-based step must bring a melee mob through the only gap in a wall.

import { describe, it, expect, beforeAll } from 'vitest';
import path from 'node:path';
import type { BattleState, Participant, Obstacle } from '../server/game/battle/state';
import { initialZoneHp } from '../server/game/battle/formulas';
import { decideMobAction } from '../server/game/battle/ai';
import { hexDistance } from '../server/game/battle/hex';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { mobNpcApMax } from '../server/game/entities/npc-stats';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
const config = gameData.battleConfig;
const items = gameData.items.items;
const mobs = gameData.mobs.mobs;

beforeAll(() => {
  setI18n(loadI18n(path.join(ROOT, 'data')));
});

function wall(q: number, r: number): Obstacle {
  return { hex: { q, r }, type: 'wall', blocksLos: true, blocksMove: true, blocksMelee: false };
}

function playerFixture(hex: { q: number; r: number }): Participant {
  return {
    id: 'player',
    kind: 'player',
    refId: '1',
    stats: { str: 3, agi: 3, int: 3, end: 3, per: 0, intel: 0 },
    hp: 200,
    hpMax: 200,
    zoneHp: initialZoneHp(200),
    ap: 21,
    apMax: 21,
    hex,
    position: 'stand',
    facing: 0,
    equipment: {
      weaponId: 'rusty_pipe',
      armor: { head: null, torso: null, arms: null, legs: null },
    },
    effects: [],
    characterName: 'Test',
  };
}

function mobFixture(hex: { q: number; r: number }): Participant {
  const def = mobs.find((m) => m.id === 'spore_youth')!;
  return {
    id: 'mob1',
    kind: 'mob',
    refId: def.id,
    stats: { ...def.stats },
    hp: def.hp,
    hpMax: def.hp,
    zoneHp: initialZoneHp(def.hp),
    ap: mobNpcApMax(def),
    apMax: mobNpcApMax(def),
    hex,
    position: 'stand',
    facing: 0,
    equipment: { weaponId: null, armor: { head: null, torso: null, arms: null, legs: null } },
    effects: [],
    mobLevel: def.level,
    mobNameKey: def.nameKey,
  };
}

function makeState(mob: Participant, player: Participant, obstacles: Obstacle[]): BattleState {
  const participants = [player, mob];
  return {
    id: '11111111-1111-4111-8111-111111111111',
    round: 2,
    status: 'active',
    phase: 'enemy_turn',
    map: { width: 14, height: 10, obstacles },
    participants,
    turnOrder: participants.map((p) => p.id),
    currentActorId: 'player',
    log: [],
    context: { locationId: 'zarya', isAmbush: false, cover: false, timeOfDay: 'day' },
    healLimit: { current: 50, max: 97, regenPerRound: 13 },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('v1.96.1 mob pathing around obstacles', () => {
  it('routes a melee mob through the only gap in a wall', () => {
    // Regression case: with the old greedy one-step approach the mob walked
    // into the pocket right of the wall spur and oscillated around (5,6)
    // forever instead of using the passable lane along r=5.
    const obstacleCoords = [
      [2, 3], [2, 9], [4, 5], [6, 0], [6, 6], [6, 7], [8, 5], [8, 8],
    ];
    const obstacles = obstacleCoords.map(([q, r]) => wall(q, r));
    const mob = mobFixture({ q: 3, r: 5 });
    const player = playerFixture({ q: 9, r: 5 });
    const state = makeState(mob, player, obstacles);
    const rng = () => 0.99;

    // Simulate enough enemy turns to reach melee range. A shortest-path step
    // never revisits a hex; the old greedy step ping-ponged in place.
    const visited = new Set<string>();
    let reached = false;
    outer: for (let round = 0; round < 6; round += 1) {
      const actor = state.participants.find((p) => p.id === 'mob1')!;
      actor.ap = actor.apMax;
      for (let action = 0; action < 8; action += 1) {
        if (hexDistance(actor.hex, player.hex) <= 1) {
          reached = true;
          break outer;
        }
        const decision = decideMobAction({
          mob: actor,
          state,
          items,
          mobs,
          config,
          rng,
        });
        if (decision.type !== 'move') break;
        actor.hex = decision.to;
        const key = `${decision.to.q},${decision.to.r}`;
        expect(visited.has(key), `hex ${key} visited twice: oscillation`).toBe(false);
        visited.add(key);
      }
    }
    expect(reached).toBe(true);
  });
});
