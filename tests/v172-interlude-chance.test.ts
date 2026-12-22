// v1.72: hidden chance riders on interlude answers.
//
// Buying a crystal from the smuggler has a 1-in-5 risk of bandits; checking the
// groaning tunnel has a 50% chance of corsairs. The chance is never shown to
// the player — only the outcome text mentions what happened.

import { beforeEach, describe, expect, it } from 'vitest';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { createCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { applyInterludeChoice } from '../server/game/world/interludes';
import { createInterlude, getOpenInterlude } from '../server/db/interlude-repo';

const DATA_DIR = './data';
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: ReturnType<typeof openDb>;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Интерлюд',
    startLocationId: 'zarya',
    items: gameData.items.items,
    newGame: true,
  });
  updateCharacter(db, { id: 1, money: 5000 });
});

function offer(templateId: string): ReturnType<typeof createInterlude> {
  return createInterlude(db, {
    characterId: 1,
    templateId,
    payload: { locationId: 'ash_road', sectorId: 'neutral' },
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  });
}

describe('v1.72 interlude chance riders', () => {
  it('adds the smuggler bandit fight only when the chance roll passes', () => {
    offer('smuggler');
    const event = getOpenInterlude(db, 1, new Date().toISOString())!;
    const hit = applyInterludeChoice({
      db,
      gameData,
      character: { id: 1 } as never,
      event,
      choiceId: 'buy',
      rng: () => 0.01, // under 0.20: the rider fires
    });
    expect(hit.ok).toBe(true);
    if (hit.ok) {
      expect(hit.resolution.battle).not.toBeNull();
      expect(hit.resolution.battle?.packSize).toBe(2);
    }
  });

  it('keeps the smuggler deal clean when the roll misses', () => {
    offer('smuggler');
    const event = getOpenInterlude(db, 1, new Date().toISOString())!;
    const miss = applyInterludeChoice({
      db,
      gameData,
      character: { id: 1 } as never,
      event,
      choiceId: 'buy',
      rng: () => 0.99, // above 0.20: no bandits
    });
    expect(miss.ok).toBe(true);
    if (miss.ok) expect(miss.resolution.battle).toBeNull();
  });

  it('brings corsairs to the groaning tunnel on a 50% roll', () => {
    offer('mine_collapse');
    const event = getOpenInterlude(db, 1, new Date().toISOString())!;
    const hit = applyInterludeChoice({
      db,
      gameData,
      character: { id: 1 } as never,
      event,
      choiceId: 'dig',
      rng: () => 0.4, // under 0.50
    });
    expect(hit.ok).toBe(true);
    if (hit.ok) {
      expect(hit.resolution.battle).not.toBeNull();
    }
  });
});
