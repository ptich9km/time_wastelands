// v0.95: nearby roles/trade endpoints, doubled raider meetings for outlaws
// and weight-debuff characters, and mass-fight travel encounters.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem } from '../server/db/inventory-repo';
import { listAgents, saveAgent } from '../server/db/agent-repo';
import { ensureAgentTick, rollAgentAmbush } from '../server/game/world/agents';
import { addReputation } from '../server/db/faction-repo';
import { markCharacterOutlaw } from '../server/game/entities/outlaw';
import { MINER_BUY_PRICE_MULT, MINER_SELL_PRICE_MULT } from '../server/game/world/nearby-trade';
import {
  agentNearbyRole,
  agentTradeMode,
  actorNearbyRole,
  actorTradeMode,
} from '../server/game/world/nearby-roles';
import {
  multiplyRaiderChance,
  getEncounterModifiers,
} from '../server/game/world/encounter-modifiers';
import { getCharacterLoadStatus } from '../server/game/items/load-status';
import {
  banditMonsterMassFightChance,
  buildTerritoryMassFightMobs,
  territoryMassFightChance,
} from '../server/game/world/mass-fight';
import { rollEncounter } from '../server/game/world/spawn';
import { rollRoadEncounter } from '../server/game/entities/faction';
import { worldRoutes } from '../server/api/world';
import { agentRoutes } from '../server/api/agents';
import { actorRoutes } from '../server/api/actor';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { getLocationActors } from '../server/game/entities/location-actor';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

function freshCharacter() {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Наблюдатель',
    startLocationId: 'zarya',
    items: gameData.items.items,
    newGame: true,
  });
}

async function makeApp(register: (app: FastifyInstance) => Promise<void>) {
  const app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData as GameData);
  await app.register(register);
  return app;
}

beforeEach(() => {
  freshCharacter();
});

afterEach(() => {
  db.close();
});

const steady = () => 0.9;

describe('v0.95 nearby roles', () => {
  it('maps actors and agents to raider/corsair/trader/miner roles', () => {
    expect(actorNearbyRole({ archetype: 'corsair', profession: 'mercenary' })).toBe('corsair');
    expect(actorNearbyRole({ archetype: 'neutral', profession: 'trader' })).toBe('trader');
    expect(actorNearbyRole({ archetype: 'neutral', profession: 'scavenger' })).toBe('miner');
    expect(actorNearbyRole({ archetype: 'faction', profession: 'mercenary' })).toBeNull();
    expect(actorTradeMode({ archetype: 'corsair', profession: 'scavenger' })).toBeNull();
    expect(actorTradeMode({ archetype: 'neutral', profession: 'trader' })).toBe('trader');

    expect(agentNearbyRole({ archetype: 'killer', profession: 'medic' })).toBe('raider');
    expect(agentNearbyRole({ archetype: 'miner', profession: 'engineer' })).toBe('miner');
    expect(agentNearbyRole({ archetype: 'producer', profession: 'scavenger' })).toBe('trader');
    expect(agentTradeMode({ archetype: 'producer', profession: 'scavenger', level: 1 })).toBe('trader');
    expect(agentTradeMode({ archetype: 'miner', profession: 'medic', level: 1 })).toBe('miner');
    expect(agentTradeMode({ archetype: 'killer', profession: 'medic', level: 1 })).toBeNull();
    expect(agentTradeMode({ archetype: 'killer', profession: 'medic', level: 12 })).toBe('generic');
  });

  it('exposes role and trade flags in the location API', async () => {
    const app = await makeApp(worldRoutes);
    const res = await app.inject({ method: 'GET', url: '/api/location/zarya?lang=ru' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(Array.isArray(body.actors)).toBe(true);
    expect(Array.isArray(body.agents)).toBe(true);
    for (const actor of body.actors) {
      expect(actor).toHaveProperty('role');
      expect(typeof actor.trade).toBe('boolean');
      if (actor.trade) {
        expect(['trader', 'miner']).toContain(actor.role);
      }
    }
    for (const agent of body.agents) {
      expect(agent).toHaveProperty('role');
      expect(typeof agent.trade).toBe('boolean');
    }
    await app.close();
  });
});

describe('v0.95 raider encounter modifiers', () => {
  it('doubles raider chances for an outlaw and for a weight debuff', () => {
    const character = getCharacter(db)!;
    const base = getEncounterModifiers(db, gameData, character);
    expect(base.raiderMultiplier).toBe(1);
    expect(base.outlaw).toBe(false);
    expect(base.overweight).toBe(false);

    markCharacterOutlaw(db, 1);
    const outlaw = getEncounterModifiers(db, gameData, getCharacter(db)!);
    expect(outlaw.raiderMultiplier).toBe(2);
    expect(outlaw.outlaw).toBe(true);
    expect(outlaw.reasons).toEqual(['outlaw']);

    db.prepare('UPDATE characters SET outlaw_until = NULL WHERE id = 1').run();
    addItem(db, 'wood', 500);
    const load = getCharacterLoadStatus(db, gameData, getCharacter(db)!);
    expect(load.overweight).toBe(true);
    expect(load.apPenalty).toBeGreaterThan(0);
    const heavy = getEncounterModifiers(db, gameData, getCharacter(db)!);
    expect(heavy.overweight).toBe(true);
    expect(heavy.raiderMultiplier).toBe(2);
    expect(heavy.reasons).toEqual(['overweight']);

    // Both conditions still give exactly double, not quadruple.
    markCharacterOutlaw(db, 1);
    const both = getEncounterModifiers(db, gameData, getCharacter(db)!);
    expect(both.raiderMultiplier).toBe(2);
    expect(both.reasons).toEqual(['outlaw', 'overweight']);
  });

  it('multiplies road patrol and agent ambush rolls and caps the chance', () => {
    expect(multiplyRaiderChance(0.22, 1)).toBeCloseTo(0.22);
    expect(multiplyRaiderChance(0.22, 2)).toBeCloseTo(0.44);
    expect(multiplyRaiderChance(0.8, 2)).toBe(0.95);

    const seq = (...values: number[]) => {
      let index = 0;
      return () => values[Math.min(index++, values.length - 1)];
    };
    expect(rollRoadEncounter(seq(0.3, 0.1), {})).toBeNull();
    expect(rollRoadEncounter(seq(0.3, 0.1), {}, undefined, 2)).not.toBeNull();

    ensureAgentTick(db, gameData, 1_000, steady);
    const killer = listAgents(db).find(
      (agent) => agent.archetype === 'killer' && agent.factionId !== null,
    )!;
    for (const other of listAgents(db)) {
      if (
        other.id !== killer.id &&
        other.locationId === killer.locationId &&
        (other.archetype === 'killer' || other.role === 'patrol')
      ) {
        other.deadAt = new Date().toISOString();
        saveAgent(db, other);
      }
    }
    addReputation(db, killer.factionId!, -40);
    // 0.5 fails the default 35% roll but passes the doubled 70% roll.
    expect(rollAgentAmbush(db, killer.locationId, () => 0.5, 501)).toBeNull();
    expect(rollAgentAmbush(db, killer.locationId, () => 0.5, 502, 2)?.id).toBe(
      killer.id,
    );
  });
});

describe('v0.95 mass fight encounters', () => {
  it('escalates a bandit/monster pack into a larger mass fight', () => {
    const location = gameData.world.locations.find((entry) => entry.id === 'ash_road')!;
    const params = {
      location,
      worldState: null,
      config: gameData.battleConfig.spawn,
      mobs: gameData.mobs.mobs,
      rng: () => 0.001,
    };
    const base = rollEncounter(params);
    const mass = rollEncounter({ ...params, massFightChance: 1 });
    expect(base.encounter).toBe(true);
    expect(mass.encounter).toBe(true);
    if (base.encounter && mass.encounter) {
      expect(base.massFight).toBeUndefined();
      expect(mass.massFight).toBe(true);
      expect(mass.mobIds.length).toBeGreaterThan(base.mobIds.length);
      expect(mass.isElite).toHaveLength(mass.mobIds.length);
      expect(mass.isGolden).toHaveLength(mass.mobIds.length);
    }
    expect(
      banditMonsterMassFightChance(
        { type: 'city', dangerLevel: 50 },
        { targetIsSafe: false, forcedEncounter: false },
      ),
    ).toBe(0);
    expect(
      banditMonsterMassFightChance(
        { type: 'waste', dangerLevel: 60 },
        { targetIsSafe: false, forcedEncounter: false },
      ),
    ).toBeCloseTo(0.34);
  });

  it('rolls owner mass-fight chances and scaled patrol groups', () => {
    expect(
      territoryMassFightChance({
        characterFactionId: 'soviet',
        controllerId: 'europe',
        outlaw: false,
        location: { type: 'camp' },
        targetIsSafe: false,
        forcedEncounter: false,
      }),
    ).toBeGreaterThan(0);
    expect(
      territoryMassFightChance({
        characterFactionId: 'soviet',
        controllerId: 'china',
        outlaw: false,
        location: { type: 'camp' },
        targetIsSafe: false,
        forcedEncounter: false,
      }),
    ).toBe(0);
    // v1.48: being an outlaw does not turn your own faction or ally against you.
    for (const controllerId of ['soviet', 'china']) {
      expect(
        territoryMassFightChance({
          characterFactionId: 'soviet',
          controllerId,
          outlaw: true,
          location: { type: 'camp' },
          targetIsSafe: false,
          forcedEncounter: false,
        }),
        controllerId,
      ).toBe(0);
    }
    expect(
      territoryMassFightChance({
        characterFactionId: 'soviet',
        controllerId: 'europe',
        outlaw: true,
        location: { type: 'camp' },
        targetIsSafe: false,
        forcedEncounter: false,
      }),
    ).toBeGreaterThan(0);
    expect(
      territoryMassFightChance({
        characterFactionId: null,
        controllerId: 'europe',
        outlaw: true,
        location: { type: 'camp' },
        targetIsSafe: false,
        forcedEncounter: false,
      }),
    ).toBeGreaterThan(0);
    expect(
      territoryMassFightChance({
        characterFactionId: null,
        controllerId: 'europe',
        outlaw: true,
        location: { type: 'city' },
        targetIsSafe: false,
        forcedEncounter: false,
      }),
    ).toBe(0);

    const location = gameData.world.locations.find((entry) => entry.id === 'pine_guard')!;
    const group = buildTerritoryMassFightMobs('europe', location, () => 0.2)!;
    expect(group.patrolLevel).toBe(location.levelRange[1]);
    expect(group.mobs.length).toBeGreaterThanOrEqual(3);
    expect(group.mobs.every((mob) => mob.id === 'europe_patrol')).toBe(true);
  });

  it('starts a territory-owner mass battle on travel', async () => {
    updateCharacter(db, { id: 1, location_id: 'ash_road', faction_id: 'soviet' });
    const app = await makeApp(worldRoutes);
    let calls = 0;
    const random = vi.spyOn(Math, 'random').mockImplementation(() => {
      calls += 1;
      if (calls === 1) return 0.01;
      if (calls === 2) return 0.2;
      return (calls * 0.37) % 1 || 0.37;
    });
    const res = await app.inject({
      method: 'POST',
      url: '/api/travel',
      payload: { to: 'pine_guard', lang: 'ru' },
    });
    random.mockRestore();
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body.massFight).toMatchObject({
      kind: 'territory_owners',
      factionId: 'europe',
    });
    expect(body.battle).toBeTruthy();
    expect(body.battle.context.massFight).toMatchObject({
      kind: 'territory_owners',
      factionId: 'europe',
    });
    expect(body.battle.context.factionVictimId).toBe('europe');
    const mobs = body.battle.participants.filter(
      (participant: { kind: string }) => participant.kind === 'mob',
    );
    expect(mobs.length).toBeGreaterThanOrEqual(3);
    expect(mobs.every((mob: { refId?: string }) => mob.refId === 'europe_patrol')).toBe(true);
    await app.close();
  });
});

describe('v0.95 nearby trade', () => {
  it('lets traders sell ammo/medicine and miners buy/sell resources via agents', async () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    const agents = listAgents(db);
    const trader = agents.find((agent) => agent.archetype === 'producer')!;
    const miner = agents.find((agent) => agent.archetype === 'miner')!;
    trader.locationId = 'zarya';
    trader.level = 12;
    saveAgent(db, trader);
    updateCharacter(db, { id: 1, location_id: 'zarya', money: 5000 });
    const app = await makeApp(agentRoutes);

    const traderView = await app.inject({
      method: 'GET',
      url: `/api/agents/${trader.id}/trade`,
    });
    expect(traderView.statusCode).toBe(200);
    const traderBody = traderView.json();
    expect(traderBody.mode).toBe('trader');
    expect(traderBody.offers.length).toBeGreaterThan(0);
    for (const offer of traderBody.offers) {
      const item = gameData.items.items.find((entry) => entry.id === offer.itemId)!;
      expect(item.type === 'ammo' || (item.type === 'consumable' && !item.tags.includes('food'))).toBe(true);
      expect(offer.price).toBe(item.price * 2);
    }
    const firstOffer = traderBody.offers[0];
    const bought = await app.inject({
      method: 'POST',
      url: `/api/agents/${trader.id}/trade/buy`,
      payload: { itemId: firstOffer.itemId },
    });
    expect(bought.statusCode).toBe(200);

    miner.locationId = 'zarya';
    saveAgent(db, miner);
    const minerView = await app.inject({
      method: 'GET',
      url: `/api/agents/${miner.id}/trade`,
    });
    expect(minerView.statusCode).toBe(200);
    const minerBody = minerView.json();
    expect(minerBody.mode).toBe('miner');
    expect(minerBody.offers.length).toBeGreaterThan(0);
    for (const offer of minerBody.offers) {
      const item = gameData.items.items.find((entry) => entry.id === offer.itemId)!;
      expect(item.tags).toContain('resource');
      expect(offer.price).toBe(Math.max(1, Math.round(item.price * MINER_SELL_PRICE_MULT)));
    }
    const sellRow = addItem(db, 'scrap_metal', 2);
    const before = getCharacter(db)!.money;
    const sold = await app.inject({
      method: 'POST',
      url: `/api/agents/${miner.id}/trade/sell`,
      payload: { inventoryId: sellRow.id, qty: 1 },
    });
    expect(sold.statusCode).toBe(200);
    const scrap = gameData.items.items.find((entry) => entry.id === 'scrap_metal')!;
    expect(sold.json().price).toBe(Math.max(1, Math.round(scrap.price * MINER_BUY_PRICE_MULT)));
    expect(getCharacter(db)!.money).toBe(before + sold.json().price);
    await app.close();
  });

  it('lets nearby actor traders and miners trade through their endpoints', async () => {
    updateCharacter(db, { id: 1, location_id: 'zarya', money: 1000 });
    const app = await makeApp(worldRoutes);
    await app.inject({ method: 'GET', url: '/api/location/zarya?lang=ru' });
    await app.close();
    const actors = getLocationActors(db, 'zarya');
    expect(actors.length).toBeGreaterThan(0);
    db.prepare(
      "UPDATE location_actors SET archetype = 'neutral', profession = 'trader', status = 'alive' WHERE id = ?",
    ).run(actors[0].id);

    const tradeApp = await makeApp(actorRoutes);
    const trader = actors[0];
    const traderRes = await tradeApp.inject({
      method: 'GET',
      url: `/api/actors/${trader.id}/trade`,
    });
    expect(traderRes.statusCode).toBe(200);
    const traderBody = traderRes.json();
    expect(traderBody.mode).toBe('trader');
    expect(traderBody.offers.map((offer: { itemId: string }) => offer.itemId)).toEqual(
      expect.arrayContaining(['medkit', 'ammo_light', 'ammo_medium']),
    );
    const offer = traderBody.offers[0];
    const qtyBefore = offer.qty;
    const bought = await tradeApp.inject({
      method: 'POST',
      url: `/api/actors/${trader.id}/trade/buy`,
      payload: { itemId: offer.itemId },
    });
    expect(bought.statusCode).toBe(200);
    const traderAgain = (
      await tradeApp.inject({ method: 'GET', url: `/api/actors/${trader.id}/trade` })
    ).json();
    expect(
      traderAgain.offers.find((entry: { itemId: string }) => entry.itemId === offer.itemId).qty,
    ).toBe(qtyBefore - 1);

    const miner = actors[0];
    db.prepare(
      "UPDATE location_actors SET archetype = 'neutral', profession = 'scavenger', status = 'alive' WHERE id = ?",
    ).run(miner.id);
    db.prepare("DELETE FROM meta WHERE key LIKE 'actor_trade_stock:%'").run();
    const minerRes = await tradeApp.inject({
      method: 'GET',
      url: `/api/actors/${miner.id}/trade`,
    });
    expect(minerRes.statusCode).toBe(200);
    const minerBody = minerRes.json();
    expect(minerBody.mode).toBe('miner');
    const resourceOffer = minerBody.offers[0];
    const resourceItem = gameData.items.items.find(
      (entry) => entry.id === resourceOffer.itemId,
    )!;
    expect(resourceOffer.price).toBe(Math.max(1, Math.round(resourceItem.price * MINER_SELL_PRICE_MULT)));
    const row = addItem(db, 'scrap_metal', 2);
    const before = getCharacter(db)!.money;
    const sold = await tradeApp.inject({
      method: 'POST',
      url: `/api/actors/${miner.id}/trade/sell`,
      payload: { inventoryId: row.id, qty: 2 },
    });
    expect(sold.statusCode).toBe(200);
    const scrap = gameData.items.items.find((entry) => entry.id === 'scrap_metal')!;
    expect(sold.json().price).toBe(Math.max(1, Math.round(scrap.price * MINER_BUY_PRICE_MULT)) * 2);
    expect(getCharacter(db)!.money).toBe(before + sold.json().price);
    await tradeApp.close();
  });
});
