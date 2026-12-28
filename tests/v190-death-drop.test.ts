// v1.89: on defeat the player loses 100% of the backpack (unequipped rows),
// equipped body slots stay in the save, and the equipped weapon is lost on a
// 10% roll. Replaces the old 25% resource loss.

import { describe, it, expect, beforeAll } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { openDb } from '../server/db';
import { runWithCharacter } from '../server/db/context';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem } from '../server/db/inventory-repo';
import { buildBattleState } from '../server/game/battle/start';
import { syncAfterBattle } from '../server/game/battle/sync';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
const cfg = gameData.battleConfig;

beforeAll(() => {
  setI18n(loadI18n(path.join(ROOT, 'data')));
});

function makeDb() {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Смертник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  return db;
}

function defeatFor(db: ReturnType<typeof makeDb>, rng: () => number) {
  updateCharacter(db, { id: 1, money: 53, location_id: 'old_crossing' });
  const character = getCharacter(db)!;
  const state = buildBattleState(
    db,
    gameData.world,
    character,
    [gameData.mobs.mobs.find((m) => m.id === 'pipe_rat')!],
    'ru',
    gameData.items.items,
    [false],
    cfg,
  );
  return syncAfterBattle({
    db,
    state: { ...state, status: 'defeat' as const, phase: 'finished' as const },
    items: gameData.items.items,
    mobs: gameData.mobs.mobs,
    config: cfg,
    levelTable: gameData.levelTable,
    world: gameData.world,
    lang: 'ru',
    rng,
  });
}

function bagCount(db: ReturnType<typeof makeDb>): number {
  return (
    db
      .prepare('SELECT COUNT(*) AS c FROM inventory WHERE equipped_slot IS NULL')
      .get() as { c: number }
  ).c;
}

function equippedCount(db: ReturnType<typeof makeDb>): number {
  return (
    db
      .prepare('SELECT COUNT(*) AS c FROM inventory WHERE equipped_slot IS NOT NULL')
      .get() as { c: number }
  ).c;
}

describe('v1.89 death drop', () => {
  it('drops the whole bag and keeps equipped slots (weapon saved on a safe roll)', () => {
    const db = makeDb();
    runWithCharacter(1, () => {
      addItem(db, 'medkit', 3);
      addItem(db, 'scrap_metal', 5);
    });
    expect(bagCount(db)).toBeGreaterThan(0);
    // The legacy starter kit already wears body slots (weapon + jacket).
    const equippedBefore = equippedCount(db);
    expect(equippedBefore).toBeGreaterThan(0);

    const result = defeatFor(db, () => 0.5);
    expect(result.rewards.lostBag?.length).toBeGreaterThan(0);
    expect(result.rewards.weaponLost).toBeFalsy();
    // 100% of the bag is gone; body slots survive.
    expect(bagCount(db)).toBe(0);
    expect(equippedCount(db)).toBe(equippedBefore);
    // The money penalty is unchanged.
    expect(result.rewards.moneyLost).toBe(6);
    // The log names the lost goods.
    expect(
      result.logEntries.some((entry) => entry.text.includes('рюкзак')),
    ).toBe(true);
  });

  it('loses the equipped weapon on the 10% roll', () => {
    const db = makeDb();
    const before = db
      .prepare(
        "SELECT COUNT(*) AS c FROM inventory WHERE equipped_slot = 'weapon'",
      )
      .get() as { c: number };
    expect(before.c).toBeGreaterThan(0);
    const result = defeatFor(db, () => 0.05);
    expect(result.rewards.weaponLost).toBe(true);
    const after = db
      .prepare(
        "SELECT COUNT(*) AS c FROM inventory WHERE equipped_slot = 'weapon'",
      )
      .get() as { c: number };
    expect(after.c).toBe(0);
  });
});
