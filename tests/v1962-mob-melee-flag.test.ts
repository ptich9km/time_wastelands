// v1.96.2: a mob attack with reach > 1 and attack.melee (plague hound lunge)
// must behave as melee: the AI closes in and attacks instead of kiting, and
// the log entry carries meta.melee with the melee wording, not gun text.

import { describe, it, expect, beforeAll } from 'vitest';
import path from 'node:path';
import type { BattleState, Participant } from '../server/game/battle/state';
import { initialZoneHp } from '../server/game/battle/formulas';
import { decideMobAction } from '../server/game/battle/ai';
import { hexDistance } from '../server/game/battle/hex';
import { runEnemyTurn } from '../server/game/battle/engine';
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

function houndFixture(hex: { q: number; r: number }): Participant {
  const def = mobs.find((m) => m.id === 'plague_hound')!;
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
    aware: true,
    mobLevel: def.level,
    mobNameKey: def.nameKey,
  };
}

function makeState(mob: Participant, player: Participant): BattleState {
  const participants = [player, mob];
  return {
    id: '11111111-1111-4111-8111-111111111111',
    round: 2,
    status: 'active',
    phase: 'enemy_turn',
    map: { width: 12, height: 10, obstacles: [] },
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

function runTurn(state: BattleState) {
  let i = 0;
  const rng = () => (i < 4 ? i++ / 10 : 0.99); // deterministic low rolls: hit lands
  return runEnemyTurn({ state, config, items, mobs, rng, lang: 'ru' });
}

describe('v1.96.2 melee-flag mob attacks (plague hound lunge)', () => {
  it('does not kite away from an adjacent player', () => {
    const mob = houndFixture({ q: 4, r: 5 });
    const player = playerFixture({ q: 5, r: 5 });
    const decision = decideMobAction({
      mob,
      state: makeState(mob, player),
      items,
      mobs,
      config,
      rng: () => 0.99,
    });
    // The old ranged logic stepped away to keep distance; a biter attacks.
    expect(decision.type).toBe('shoot');
    expect(hexDistance(mob.hex, player.hex)).toBe(1);
  });

  it('closes in from out of reach instead of shooting from afar', () => {
    const mob = houndFixture({ q: 2, r: 5 });
    const player = playerFixture({ q: 7, r: 5 });
    for (let step = 0; step < 6; step += 1) {
      const distance = hexDistance(mob.hex, player.hex);
      if (distance <= 2) break;
      mob.ap = mob.apMax;
      const decision = decideMobAction({
        mob,
        state: makeState(mob, player),
        items,
        mobs,
        config,
        rng: () => 0.99,
      });
      expect(decision.type, `distance ${distance}`).toBe('move');
      if (decision.type === 'move') mob.hex = decision.to;
    }
  });

  it('logs a melee hit with meta.melee and melee wording', () => {
    const mob = houndFixture({ q: 4, r: 5 });
    const player = playerFixture({ q: 5, r: 5 });
    const state = makeState(mob, player);
    const { newState } = runTurn(state);
    const hits = newState.log.filter(
      (entry) => entry.actor === 'mob1' && (entry.type === 'hit' || entry.type === 'miss'),
    );
    expect(hits.length).toBeGreaterThan(0);
    const hit = hits.find((entry) => entry.type === 'hit');
    expect(hit).toBeTruthy();
    expect(hit!.meta?.melee).toBe(true);
    expect(hit!.text).toContain('бьёт');
  });
});
