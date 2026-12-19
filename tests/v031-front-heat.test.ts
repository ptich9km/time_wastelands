// v0.31: front tokens and faction heat.
//
// Killing a faction's patrol pays the factions that hunt it (front tokens) and
// raises the victim's heat. Heat decays one point per game day and scales both
// the road-encounter chance and the patrol pack size.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { loadGameData } from '../server/schemas/loader';
import {
  FACTIONS,
  rollRoadEncounter,
  recordFactionAttack,
} from '../server/game/entities/faction';
import {
  GAME_DAY_MS,
  getFrontTokens,
  getHeat,
  heatPackSize,
  spendFrontTokens,
} from '../server/game/entities/faction-front';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Фронтовик',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
});

afterEach(() => {
  db.close();
});

describe('v0.31 front tokens', () => {
  it('pays the victim faction enemies for a won patrol fight', () => {
    const victim = 'soviet';
    const payees = FACTIONS.filter(
      (faction) => faction.contract.targetFactionId === victim,
    ).map((faction) => faction.id);
    expect(payees.length).toBeGreaterThan(0);

    recordFactionAttack(db, victim);

    const tokens = getFrontTokens(db);
    for (const factionId of payees) {
      expect(tokens[factionId], factionId).toBe(1);
    }
    // The victim itself earns nothing.
    expect(tokens[victim] ?? 0).toBe(0);
  });

  it('spends only what the character owns', () => {
    recordFactionAttack(db, 'soviet');
    const payee = FACTIONS.find(
      (faction) => faction.contract.targetFactionId === 'soviet',
    )!.id;
    expect(spendFrontTokens(db, payee, 1)).toBe(true);
    expect(getFrontTokens(db)[payee] ?? 0).toBe(0);
    expect(spendFrontTokens(db, payee, 1)).toBe(false);
  });

  it('pays the character own faction for killing any hostile faction', () => {
    db.prepare("UPDATE characters SET faction_id = 'soviet' WHERE id = 1").run();
    // Europe is not the Soviet contract target (USA is), but it is a hostile bloc.
    recordFactionAttack(db, 'europe');
    expect(getFrontTokens(db).soviet).toBe(1);
    expect(getFrontTokens(db).china).toBe(1);
    // USA is both hostile and the Soviet contract target: still only one token.
    recordFactionAttack(db, 'usa');
    expect(getFrontTokens(db).soviet).toBe(2);
    expect(getFrontTokens(db).china).toBe(1);
    // An allied faction never pays a token.
    recordFactionAttack(db, 'china');
    expect(getFrontTokens(db).soviet).toBe(2);
  });
});

describe('v0.31 faction heat', () => {
  it('grows by one per won patrol kill', () => {
    recordFactionAttack(db, 'usa');
    recordFactionAttack(db, 'usa');
    expect(getHeat(db).usa).toBe(2);
  });

  it('decays one point per game day', () => {
    recordFactionAttack(db, 'europe');
    recordFactionAttack(db, 'europe');
    recordFactionAttack(db, 'europe');
    const old = new Date(Date.now() - 2 * GAME_DAY_MS - 1000).toISOString();
    db.prepare(
      "UPDATE character_faction_heat SET updated_at = ? WHERE faction_id = 'europe'",
    ).run(old);
    expect(getHeat(db).europe).toBe(1);
    // Reading again without another day does not decay further.
    expect(getHeat(db).europe).toBe(1);
  });

  it('sizes the answering patrol by heat', () => {
    expect(heatPackSize(0)).toBe(1);
    expect(heatPackSize(2)).toBe(1);
    expect(heatPackSize(3)).toBe(2);
    expect(heatPackSize(6)).toBe(3);
    expect(heatPackSize(10)).toBe(4);
    expect(heatPackSize(99)).toBe(4);
  });
});

describe('v0.31 heat changes road encounters', () => {
  it('raises the encounter chance above the base 22%', () => {
    const roll = (value: number) => () => value;
    // 0.25 is above the base chance but below the heat-boosted one.
    expect(rollRoadEncounter(roll(0.25))).toBeNull();
    expect(
      rollRoadEncounter(roll(0.25), { soviet: 10, usa: 10, europe: 10, china: 10 }),
    ).not.toBeNull();
  });

  it('weights the picked faction toward the one that hunts hardest', () => {
    const sequence = (...values: number[]) => {
      let index = 0;
      return () => values[Math.min(index++, values.length - 1)];
    };
    const encounter = rollRoadEncounter(sequence(0.01, 0.5), {
      soviet: 100,
      usa: 0,
      europe: 0,
      china: 0,
    });
    expect(encounter?.factionId).toBe('soviet');

    // v1.48: own faction and ally never appear as road patrols for a member.
    for (const value of [0, 0.2, 0.5, 0.8, 0.999]) {
      const memberEncounter = rollRoadEncounter(
        sequence(0.01, value),
        {},
        undefined,
        1,
        'soviet',
      );
      expect(memberEncounter?.factionId, String(value)).toBeDefined();
      expect(['soviet', 'china']).not.toContain(memberEncounter?.factionId);
    }
  });
});
