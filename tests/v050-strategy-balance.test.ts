// v0.50: strategic balance. Base supply income, the minimum faction trickle,
// the attack-commitment gate and the military regeneration cap keep the OOS
// layer alive after day 1 instead of freezing it on the first tick.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import {
  ensureStrategySeeded,
  ensureStrategyTick,
  shouldCommitAttack,
  STRATEGY_TICK_MS,
} from '../server/game/world/strategy';
import {
  getFactionStrategy,
  listFactionStrategies,
  listLocationStrategies,
  saveFactionStrategy,
  saveLocationStrategy,
} from '../server/db/strategy-repo';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Балансир',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
  ensureStrategySeeded(db, gameData);
});

afterEach(() => {
  db.close();
});

function setController(locationId: string, controllerId: string | null): void {
  const row = listLocationStrategies(db).find((state) => state.locationId === locationId)!;
  saveLocationStrategy(db, { ...row, controllerId });
}

function setGarrison(locationId: string, garrison: number): void {
  const row = listLocationStrategies(db).find((state) => state.locationId === locationId)!;
  saveLocationStrategy(db, { ...row, garrison });
}

function setAllNeutral(): void {
  for (const row of listLocationStrategies(db)) {
    saveLocationStrategy(db, { ...row, controllerId: null });
  }
}

function setFaction(
  factionId: string,
  patch: { military?: number; supplies?: number; scrap?: number; polymer?: number },
): void {
  const row = getFactionStrategy(db, factionId)!;
  saveFactionStrategy(db, { ...row, ...patch });
}

function tick(now: number): void {
  ensureStrategyTick(db, gameData, now, () => 0.9, new Set());
}

function controllerOf(locationId: string): string | null {
  return listLocationStrategies(db).find((state) => state.locationId === locationId)?.controllerId ?? null;
}

describe('v0.50 strategic balance', () => {
  it('holds a small army and commits a large one', () => {
    expect(shouldCommitAttack(9, 1, 0)).toBe(false);
    expect(shouldCommitAttack(20, 30, 0)).toBe(false);
    expect(shouldCommitAttack(20, 14, 0)).toBe(true);
    expect(shouldCommitAttack(39, 30, 0)).toBe(false);
    expect(shouldCommitAttack(40, 94, 0)).toBe(true);
    expect(shouldCommitAttack(80, 94, 12)).toBe(true);
  });

  it('holds a small army at a defended city, then takes it with 40+', () => {
    // Soviet owns the whole map except Pepel, so the city is the only border
    // target. Zarya is excluded: the central sector is a safe zone. A faction
    // base has fortification 30; a 40-army attack still clears it.
    for (const row of listLocationStrategies(db)) {
      saveLocationStrategy(db, { ...row, controllerId: 'soviet' });
    }
    setController('zarya', null);
    setController('pepel', null);
    setGarrison('pepel', 0);
    setFaction('soviet', { military: 20, supplies: 1000, scrap: 1000, polymer: 1000 });
    for (const id of ['usa', 'europe', 'china']) setFaction(id, { military: 0 });

    tick(1_000);
    expect(controllerOf('pepel')).toBeNull();
    expect(controllerOf('zarya')).toBeNull();
    // Regeneration moves 20 -> 21 next tick, still below the commitment army.
    tick(1_000 + STRATEGY_TICK_MS);
    expect(controllerOf('pepel')).toBeNull();

    setFaction('soviet', { military: 40 });
    tick(1_000 + STRATEGY_TICK_MS * 2);
    expect(controllerOf('pepel')).toBe('soviet');
    expect(controllerOf('zarya')).toBeNull();
  });

  it('pays base supplies from any controlled ground and does not burn resources at the army cap', () => {
    setAllNeutral();
    // One Soviet mine: +1 supply and +3 scrap from the location, -1 supply
    // upkeep, +1/+1 minimum trickle. The army is at the cap, so regeneration
    // must not consume the stockpile.
    setController('deadly_yohoho_mine', 'soviet');
    const mine = listLocationStrategies(db).find(
      (state) => state.locationId === 'deadly_yohoho_mine',
    )!;
    saveLocationStrategy(db, { ...mine, garrison: 30 });
    setFaction('soviet', { military: 80, supplies: 10, scrap: 10, polymer: 10 });
    for (const id of ['usa', 'europe', 'china']) setFaction(id, { military: 0 });

    tick(1_000);

    const soviet = getFactionStrategy(db, 'soviet')!;
    expect(soviet.supplies).toBe(11);
    expect(soviet.scrap).toBe(14);
  });

  it('gives a landless faction a minimum supplies/scrap trickle', () => {
    setAllNeutral();
    setFaction('usa', { military: 45, supplies: 0, scrap: 0, polymer: 0 });
    for (const id of ['soviet', 'europe', 'china']) setFaction(id, { military: 0 });

    tick(1_000);

    const usa = getFactionStrategy(db, 'usa')!;
    expect(usa.supplies).toBe(1);
    expect(usa.scrap).toBe(1);
    expect(usa.military).toBe(45);
    expect(listFactionStrategies(db)).toHaveLength(4);
  });
});
