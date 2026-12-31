// v0.65: political missions, faction patrol quests, office blueprint rotation
// and the faction-shop rule.
//
// The shop check is data-only: a faction base must sell its own weapon line and
// nothing else. Untagged improvised guns are shared supply.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter, updateCharacter } from '../server/db/character-repo';
import { addItem, countItem, equipItem } from '../server/db/inventory-repo';
import { getReputation } from '../server/db/faction-repo';
import { loadGameData } from '../server/schemas/loader';
import {
  completeMission,
  getMission,
  missionReputationChanges,
} from '../server/game/entities/mission';
import {
  ensureOfficeBlueprints,
  buyOfficeBlueprint,
  officeBlueprintPool,
} from '../server/game/entities/office-blueprints';
import { addMissionTokens, getMissionTokens } from '../server/game/entities/mission-currency';

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const gameData = loadGameData(DATA_DIR);
const MISSIONS = gameData.missions!.missions;
const QUESTS = gameData.quests.quests;

const SHOP_OWNER: Record<string, string | null> = {
  soviet_base_shop: 'soviet',
  pepel_shop: 'usa',
  rusty_key_shop: 'europe',
  caravan_shop: 'china',
  zarya_shop: null,
};

function makeDb(locationId = 'pepel'): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, { name: 'Контрактник', startLocationId: locationId, newGame: true });
  updateCharacter(db, { id: 1, money: 5000, location_id: locationId });
  const bag = addItem(db, 'duffel_bag', 1, null, [], true);
  equipItem(db, getCharacter(db)!, bag.id, gameData);
  return db;
}

describe('v0.65 faction shops', () => {
  it('sells only its own faction weapons on a faction base', () => {
    const items = new Map(
      gameData.items.items.map((item) => [item.id, item]),
    );
    const shops = JSON.parse(
      fs.readFileSync(path.join(DATA_DIR, 'shops.json'), 'utf8'),
    ).shops as Array<{ id: string; stock: Array<{ itemId: string }> }>;
    for (const shop of shops) {
      if (!(shop.id in SHOP_OWNER)) continue;
      const owner = SHOP_OWNER[shop.id];
      for (const row of shop.stock) {
        const item = items.get(row.itemId);
        if (!item) continue;
        if (item.type !== 'weapon' && item.type !== 'throwable') continue;
        const tag = item.tags.find((entry) => entry.startsWith('faction:'));
        if (!tag) continue;
        expect(tag.split(':')[1], `${shop.id}/${item.id}`).toBe(owner);
      }
    }
    // v0.98 audit: every faction blueprint points at its own faction weapon.
    for (const offer of gameData.factionBlueprints?.offers ?? []) {
      const output = items.get(offer.weaponId ?? offer.armorId ?? '');
      expect(output?.tags, offer.itemId).toContain(`faction:${offer.factionId}`);
    }
    // Luger P08 and Carl Gustaf M1 are explicitly Europe's own roster.
    for (const id of ['luger_p08', 'cgm1']) {
      expect(items.get(id)?.tags, id).toContain('faction:europe');
    }
  });
});

describe('v0.65 mission content', () => {
  it('covers the 4-6 band for the USA and China offices', () => {
    const usa = MISSIONS.find((mission) => mission.id === 'pepel_sweep');
    const china = MISSIONS.find((mission) => mission.id === 'caravan_convoy_guard');
    expect(usa).toMatchObject({ officeLocationId: 'pepel', minLevel: 4, maxLevel: 6 });
    expect(china).toMatchObject({
      officeLocationId: 'caravan_stop',
      minLevel: 4,
      maxLevel: 6,
    });
  });

  it('cools the enemy, the ally and the remaining faction on completion', () => {
    const mission = getMission('pepel_sweep', MISSIONS)!;
    expect(missionReputationChanges(mission, 10)).toEqual([
      { factionId: 'usa', amount: 10 },
      { factionId: 'soviet', amount: -10 },
      { factionId: 'europe', amount: -5 },
      { factionId: 'china', amount: -3 },
    ]);
  });

  it('applies the negative reputation inside completeMission', () => {
    const db = makeDb();
    const mission = getMission('pepel_sweep', MISSIONS)!;
    db.prepare(
      `INSERT INTO mission_runs (character_id, mission_id, current_room, status)
       VALUES (1, ?, 0, 'active')`,
    ).run(mission.id);
    const run = db
      .prepare("SELECT id FROM mission_runs WHERE character_id = 1 AND status = 'active'")
      .get() as { id: number };
    const result = completeMission(db, mission, {
      id: run.id,
      missionId: mission.id,
      currentRoom: 0,
      status: 'active',
      startedAt: '',
      finishedAt: null,
    }, 2, gameData.items.items);
    expect(result.ok).toBe(true);
    expect(getReputation(db, 'usa')).toBe(10);
    expect(getReputation(db, 'soviet')).toBe(-10);
    expect(getReputation(db, 'europe')).toBe(-5);
    expect(getReputation(db, 'china')).toBe(-3);
    db.close();
  });

  it('adds one patrol-hunt quest per faction', () => {
    const expected: Record<string, string> = {
      soviet_patrol_hunt: 'usa_patrol',
      usa_patrol_hunt: 'soviet_patrol',
      europe_patrol_hunt: 'china_patrol',
      china_patrol_hunt: 'europe_patrol',
    };
    for (const [questId, targetId] of Object.entries(expected)) {
      const quest = QUESTS.find((entry) => entry.id === questId);
      expect(quest, questId).toBeTruthy();
      expect(quest!.objectives[0]).toMatchObject({ type: 'kill', targetId, count: 3 });
    }
  });
});

describe('v0.65 office blueprints', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = makeDb('pepel');
  });
  afterEach(() => db.close());

  it('stocks guaranteed backpacks plus 4-5 random scrolls, replaces the batch', () => {
    const first = ensureOfficeBlueprints(db, gameData, 'pepel', {
      now: 1_000_000,
      rng: () => 0.42,
    });
    // v1.99.5: every batch carries the tactical and assault backpack
    // blueprints guaranteed (canvas comes from the level-2 quest, duffel is a
    // free starter), so the total is 2 + the random 4-5 sample.
    expect(first.length).toBeGreaterThanOrEqual(6);
    expect(first.length).toBeLessThanOrEqual(7);
    const backpacks = first.filter((offer) => offer.itemId.includes('backpack'));
    expect(backpacks.length).toBe(2);
    // User-priced rule: tokens = recipe level × 3, tags = level × 150.
    const byPrice = new Map(backpacks.map((o) => [o.priceTokens, o]));
    expect(byPrice.get(12)?.priceMoney).toBe(600);
    expect(byPrice.get(18)?.priceMoney).toBe(900);
    expect(first.every((offer) => offer.itemId.startsWith('recipe_') ||
      offer.itemId.startsWith('blueprint_'))).toBe(true);
    expect(officeBlueprintPool(gameData).every((id) => !id.includes('faction'))).toBe(true);

    const next = ensureOfficeBlueprints(db, gameData, 'pepel', {
      now: 1_000_000 + 5 * 60 * 60 * 1000,
      rng: () => 0.77,
    });
    const oldIds = new Set(first.map((offer) => offer.id));
    expect(next.some((offer) => oldIds.has(offer.id))).toBe(false);
    const rows = db
      .prepare('SELECT COUNT(*) AS n FROM office_blueprints WHERE office_location_id = ?')
      .get('pepel') as { n: number };
    expect(rows.n).toBe(next.length);
  });

  it('requires both army tags and operation tokens for a blueprint', () => {
    const offers = ensureOfficeBlueprints(db, gameData, 'pepel', {
      now: Date.now(),
      rng: () => 0.2,
    });
    const first = offers[0];

    // Tags alone are not enough: tokens are missing and nothing is charged.
    const beforeMoney = getCharacter(db)!.money;
    expect(buyOfficeBlueprint(db, gameData, first.id)).toEqual({
      ok: false,
      error: 'not_enough_tokens',
    });
    expect(getCharacter(db)!.money).toBe(beforeMoney);
    expect(countItem(db, first.itemId)).toBe(0);

    addMissionTokens(db, 500);
    const beforeTokens = getMissionTokens(db);
    const buy = buyOfficeBlueprint(db, gameData, first.id);
    expect(buy.ok).toBe(true);
    expect(getCharacter(db)!.money).toBe(beforeMoney - first.priceMoney);
    expect(getMissionTokens(db)).toBe(beforeTokens - first.priceTokens);
    expect(countItem(db, first.itemId)).toBe(1);

    // Tokens alone are not enough either.
    const second = offers[1];
    updateCharacter(db, { id: 1, money: 0 });
    const tokenOnly = buyOfficeBlueprint(db, gameData, second.id);
    expect(tokenOnly).toEqual({ ok: false, error: 'not_enough_money' });
    expect(getMissionTokens(db)).toBe(beforeTokens - first.priceTokens);

    const stale = buyOfficeBlueprint(db, gameData, first.id);
    expect(stale).toEqual({ ok: false, error: 'not_found' });
  });

  it('rejects a purchase from another city', () => {
    const offers = ensureOfficeBlueprints(db, gameData, 'pepel', {
      now: Date.now(),
      rng: () => 0.1,
    });
    updateCharacter(db, { id: 1, location_id: 'ash_road' });
    expect(buyOfficeBlueprint(db, gameData, offers[0].id)).toEqual({
      ok: false,
      error: 'not_at_office',
    });
  });
});

describe('v0.65 radio follow-up data', () => {
  it('the card starts the radio_deal quest with three steps', () => {
    const card = gameData.interludes!.interludes.find((entry) => entry.id === 'radio_voice')!;
    const accept = card.choices.find((choice) => choice.id === 'accept')!;
    expect(accept.effects.startQuest).toBe('radio_deal');
    const quest = QUESTS.find((entry) => entry.id === 'radio_deal')!;
    expect(quest.objectives.map((objective) => objective.type)).toEqual([
      'talk',
      'kill',
      'fetch',
    ]);
  });
});
