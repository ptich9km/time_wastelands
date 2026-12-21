// v0.37-fix: regression tests for the findings of docs/journal/audit09122026.txt
// that turned out to be real. Each case names the audit item it pins.

import { beforeAll, describe, expect, it, afterEach } from 'vitest';
import { mobNpcApMax } from '../server/game/entities/npc-stats';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { createBattle, updateBattleState } from '../server/db/battle-repo';
import { buildBattleState } from '../server/game/battle/start';
import { syncAfterBattle } from '../server/game/battle/sync';
import { applyAction, shootChance } from '../server/game/battle/engine';
import type { BattleState, Participant } from '../server/game/battle/state';
import { initialZoneHp } from '../server/game/battle/formulas';
import { getPerkBonuses } from '../server/game/entities/perk';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const config = gameData.battleConfig;
const items = gameData.items.items;
const mobs = gameData.mobs.mobs;
const NOW = '2026-01-01T00:00:00.000Z';
const ZERO = getPerkBonuses([], gameData.perks.perks);

beforeAll(() => {
  setI18n(loadI18n(DATA_DIR));
});

function player(over: Partial<Participant> = {}): Participant {
  return {
    id: 'player',
    kind: 'player',
    refId: '1',
    side: 'player',
    stats: { str: 3, agi: 3, int: 3, end: 3, per: 10, intel: 0 },
    hp: 65,
    hpMax: 65,
    zoneHp: initialZoneHp(65),
    ap: 21,
    apMax: 21,
    hex: { q: 1, r: 3 },
    position: 'stand',
    facing: 0,
    equipment: {
      weaponId: 'army_pistol',
      armor: { head: null, torso: null, arms: null, legs: null },
    },
    weaponCharges: 8,
    ammoPools: { light: 40 },
    effects: [],
    characterName: 'Test',
    ...over,
  };
}

function mob(id: string, mobId: string, hex: { q: number; r: number }): Participant {
  const def = mobs.find((entry) => entry.id === mobId)!;
  return {
    id,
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
    facing: 3,
    equipment: { weaponId: null, armor: { head: null, torso: null, arms: null, legs: null } },
    effects: [],
    mobLevel: def.level,
    mobNameKey: def.nameKey,
  };
}

function makeState(participants: Participant[], phase: BattleState['phase'] = 'player_turn'): BattleState {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    round: 1,
    status: 'active',
    phase,
    map: { width: 10, height: 10, obstacles: [] },
    participants,
    turnOrder: participants.map((entry) => entry.id),
    currentActorId: phase === 'player_turn' ? participants[0].id : participants[1].id,
    log: [],
    context: { locationId: 'zarya', isAmbush: false, cover: false, timeOfDay: 'day' },
    healLimit: { current: 50, max: 97, regenPerRound: 13 },
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function act(
  state: BattleState,
  action: Parameters<typeof applyAction>[0]['action'],
  rngValues: number[] = [0],
  extra: Partial<Parameters<typeof applyAction>[0]> = {},
) {
  let index = 0;
  const rng = () => (index < rngValues.length ? rngValues[index++] : 0.99);
  return applyAction({
    state,
    action,
    config,
    items,
    mobs,
    rng,
    lang: 'ru',
    ...extra,
  });
}

describe('P1-3 aim stays under the accuracy ceiling', () => {
  it('does not push a capped hit chance above hit.clampMax', () => {
    const aimed = act(makeState([player({ stats: { str: 3, agi: 3, int: 3, end: 3, per: 40, intel: 0 } }), mob('mob_1', 'pipe_rat', { q: 2, r: 3 })]), { type: 'aim' });
    expect(aimed.ok).toBe(true);
    if (!aimed.ok) return;
    const aimedPlayer = aimed.newState.participants.find((entry) => entry.id === 'player')!;
    const target = aimed.newState.participants.find((entry) => entry.id === 'mob_1')!;
    const weapon = items.find((entry) => entry.id === 'army_pistol');
    if (weapon?.type !== 'weapon') throw new Error('fixture');
    const chance = shootChance({
      player: aimedPlayer,
      target,
      weapon,
      zone: 'torso',
      distanceHexes: 1,
      config,
    });
    expect(chance).toBeLessThanOrEqual(config.hit.clampMax);
  });
});

describe('P1-4 rocket blast inherits the shooter damage modifiers', () => {
  it('doubles neighbour blast damage when the shooter has damageMult 2', () => {
    const run = (damageMult: number) => {
      const shooter = player({
        equipment: {
          weaponId: 'rpg7',
          armor: { head: null, torso: null, arms: null, legs: null },
        },
        weaponCharges: 1,
        ammoPools: { heavy: 5 },
      });
      const state = makeState([shooter, mob('mob_1', 'rust_hulk', { q: 2, r: 3 }), mob('mob_2', 'rust_hulk', { q: 3, r: 3 })]);
      const result = act(state, { type: 'shoot', targetId: 'mob_1', zone: 'torso' }, Array(20).fill(0), {
        playerBonuses: { ...ZERO, damageMult },
      });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('shoot failed');
      const neighbour = result.newState.participants.find((entry) => entry.id === 'mob_2')!;
      return neighbour.hpMax - neighbour.hp;
    };
    const plain = run(1);
    const boosted = run(2);
    expect(plain).toBeGreaterThan(0);
    expect(boosted).toBe(plain * 2);
  });
});

describe('P1-4 armor flat comes from the participant that is hit', () => {
  it('a PvP defender keeps their own perk armor when a player shoots them', () => {
    const run = (armorBonusFlat: number) => {
      const defender = player({
        id: 'player_2',
        refId: '2',
        side: 'enemy',
        hex: { q: 3, r: 3 },
        armorBonusFlat: armorBonusFlat || undefined,
      });
      const state = makeState([player(), defender]);
      const result = act(state, { type: 'shoot', targetId: 'player_2', zone: 'torso' }, [0, 0, 0], {
        playerBonuses: ZERO,
      });
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error('shoot failed');
      const hit = result.newState.participants.find((entry) => entry.id === 'player_2')!;
      return hit.hpMax - hit.hp;
    };
    expect(run(20)).toBeLessThan(run(0));
  });
});

describe('P0-1 victory settles ammo exactly once', () => {
  let db: Database.Database | null = null;

  afterEach(() => {
    if (db) db.close();
    db = null;
  });

  it('deducts spent rounds once on victory (legacy state without live pools)', () => {
    db = openDb(':memory:');
    createCharacter(db, {
      name: 'Стрелок',
      startLocationId: gameData.world.startLocationId,
      items: gameData.items.items,
    });
    db.prepare("UPDATE inventory SET equipped_slot = NULL WHERE equipped_slot = 'weapon'").run();
    addItem(db, 'army_pistol', 1, 'weapon', [], true);
    addItem(db, 'ammo_light', 10);
    const state = buildBattleState(
      db,
      gameData.world,
      getCharacter(db)!,
      [gameData.mobs.mobs[0]],
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
    );
    const participant = state.participants.find((entry) => entry.kind === 'player')!;
    // Drop the live pools so settlement takes the legacy whole-pack branch,
    // which consumes inventory rows directly (the branch a duplicate call
    // would double-charge).
    delete participant.ammoPools;
    delete participant.ammoPoolsByItem;
    delete participant.ammoStart;
    delete participant.ammoReserve;
    delete participant.ammoTotal;
    participant.weaponCharges = 5; // three rounds fired out of eight

    const victory: BattleState = {
      ...state,
      participants: state.participants.map((entry) =>
        entry.kind === 'mob' ? { ...entry, hp: 0 } : entry,
      ),
      status: 'victory',
      phase: 'finished',
    };
    createBattle(db, victory);
    updateBattleState(db, victory);

    syncAfterBattle({
      db,
      state: victory,
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      config: gameData.battleConfig,
      levelTable: gameData.levelTable,
      world: gameData.world,
      lang: 'ru',
      perks: gameData.perks.perks,
      professions: gameData.professions.professions,
      quests: gameData.quests.quests,
    });

    const ammo = getInventory(db).find((row) => row.itemId === 'ammo_light');
    // 10 starting rounds minus the three actually fired, not six.
    expect(ammo?.qty ?? 0).toBe(7);
  });
});
