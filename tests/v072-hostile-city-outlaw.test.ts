// v0.72: hostile faction cities and murderer/outlaw marks.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { worldRoutes } from '../server/api/world';
import { agentRoutes } from '../server/api/agents';
import { createCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem, equipItem } from '../server/db/inventory-repo';
import { getBattle } from '../server/db/battle-repo';
import { listFeedEvents } from '../server/db/feed-repo';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import {
  isFactionHostile,
  hostileCityController,
} from '../server/game/world/hostile-city';
import {
  isAgentOutlaw,
  isCharacterOutlaw,
  markAgentOutlaw,
  recordPlayerMurders,
} from '../server/game/entities/outlaw';
import { ensureAgents, ensureAgentTick, AGENT_TICK_MS } from '../server/game/world/agents';
import { listAgents, saveAgent, getAgent } from '../server/db/agent-repo';
import { buildBattleState, FIELD_MAP_SIZE } from '../server/game/battle/start';
import type { BattleState } from '../server/game/battle/state';
import { syncAfterBattle } from '../server/game/battle/sync';
import { getCharacter } from '../server/db/character-repo';
import { runWithCharacter } from '../server/db/context';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
  return db;
}

describe('v0.72 hostile faction cities', () => {
  let db: Database.Database;
  let app: FastifyInstance;

  beforeEach(async () => {
    db = makeDb();
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(worldRoutes);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('recognizes enemies but not the same faction or allies', () => {
    expect(isFactionHostile('soviet', 'usa')).toBe(true);
    expect(isFactionHostile('europe', 'china')).toBe(true);
    expect(isFactionHostile('soviet', 'china')).toBe(false);
    expect(isFactionHostile('usa', 'europe')).toBe(false);
    expect(isFactionHostile('soviet', 'soviet')).toBe(false);
    expect(isFactionHostile(null, 'usa')).toBe(false);
  });

  it('attacks an enemy-faction character on arrival with guards and locals', async () => {
    updateCharacter(db, {
      id: 1,
      level: 10,
      str: 20,
      agi: 20,
      int: 20,
      end: 20,
      faction_id: 'soviet',
      location_id: 'south_road',
    });
    const pipe = addItem(db, 'rusty_pipe', 1, null, [], true);
    equipItem(db, getCharacter(db, 1)!, pipe.id, gameData);

    const res = await app.inject({
      method: 'POST',
      url: '/api/travel',
      payload: { to: 'pepel' },
    });
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body.battle).toBeTruthy();
    expect(body.hostileCity).toMatchObject({
      cityId: 'pepel',
      factionId: 'usa',
    });
    const battle = getBattle(db, body.battle.id)!;
    expect(battle.context.hostileCityId).toBe('pepel');
    expect(battle.context.hostileCityFactionId).toBe('usa');
    expect(battle.context.factionVictimId).toBe('usa');
    const enemies = battle.participants.filter((p) => p.kind === 'mob');
    expect(enemies.some((p) => p.refId === 'usa_patrol')).toBe(true);
    expect(enemies.some((p) => p.refId?.startsWith('actor_'))).toBe(true);
    expect(enemies.length).toBeGreaterThanOrEqual(3);
    expect(battle.log.some((entry) => entry.text.includes('Pepel') || entry.text.includes('Пепел'))).toBe(true);
  });

  it('lets a neutral character enter a faction city without a hostile battle', async () => {
    updateCharacter(db, {
      id: 1,
      level: 20,
      str: 20,
      agi: 20,
      int: 20,
      end: 20,
      faction_id: null,
      location_id: 'old_crossing',
    });
    // Avoid relying on random travel rolls: check the resolver directly.
    const pepel = gameData.world.locations.find((loc) => loc.id === 'pepel')!;
    expect(hostileCityController(db, gameData, getCharacter(db, 1)!, pepel)).toBeNull();
    updateCharacter(db, { id: 1, faction_id: 'soviet' });
    expect(hostileCityController(db, gameData, getCharacter(db, 1)!, pepel)).toBe('usa');
    updateCharacter(db, { id: 1, faction_id: 'china' });
    expect(hostileCityController(db, gameData, getCharacter(db, 1)!, pepel)).toBe('usa');
    updateCharacter(db, { id: 1, faction_id: 'usa' });
    expect(hostileCityController(db, gameData, getCharacter(db, 1)!, pepel)).toBeNull();
  });
});

describe('v0.72 murderer/outlaw marking', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = makeDb();
  });

  afterEach(() => db.close());

  it('marks a character when they defeat a person and writes a chronicle kill event', () => {
    const character = getCharacter(db, 1)!;
    const state = {
      status: 'victory',
      participants: [
        { kind: 'player', side: 'player', hp: 40 },
        { kind: 'mob', side: 'enemy', hp: 0, refId: 'actor_1' },
      ],
    } as unknown as BattleState;
    const bandit = gameData.mobs.mobs.find((mob) => mob.id === 'bandit_scout')!;
    const mobs = [{ ...bandit, id: 'actor_1' }];
    const marked = recordPlayerMurders(db, character, state, mobs, 'ash_road');
    expect(marked).toBe(true);
    const updated = getCharacter(db, 1)!;
    expect(isCharacterOutlaw(updated)).toBe(true);
    const events = listFeedEvents(db);
    expect(events[0]).toMatchObject({
      kind: 'player_kill',
      payload: {
        killerId: 1,
        killerName: 'Странник',
        locationId: 'ash_road',
      },
    });
  });

  it('does not mark a character for killing ordinary human-tagged bandits', () => {
    const character = getCharacter(db, 1)!;
    const state = {
      status: 'victory',
      participants: [
        { kind: 'player', side: 'player', hp: 40 },
        { kind: 'mob', side: 'enemy', hp: 0, refId: 'bandit_scout' },
      ],
    } as unknown as BattleState;
    const mobs = gameData.mobs.mobs.filter((mob) => mob.id === 'bandit_scout');
    expect(recordPlayerMurders(db, character, state, mobs, 'ash_road')).toBe(false);
    expect(isCharacterOutlaw(getCharacter(db, 1)!)).toBe(false);
    expect(listFeedEvents(db)).toHaveLength(0);
  });

  it('does not mark a character for killing an animal', () => {
    const character = getCharacter(db, 1)!;
    const state = {
      status: 'victory',
      participants: [
        { kind: 'player', side: 'player', hp: 40 },
        { kind: 'mob', side: 'enemy', hp: 0, refId: 'pipe_rat' },
      ],
    } as unknown as BattleState;
    const mobs = gameData.mobs.mobs.filter((mob) => mob.id === 'pipe_rat');
    expect(recordPlayerMurders(db, character, state, mobs, 'ash_road')).toBe(false);
    expect(isCharacterOutlaw(getCharacter(db, 1)!)).toBe(false);
    expect(listFeedEvents(db)).toHaveLength(0);
  });

  it('integrates with syncAfterBattle for a real person victory', () => {
    const character = getCharacter(db, 1)!;
    const bandit = gameData.mobs.mobs.find((mob) => mob.id === 'bandit_scout')!;
    const personMobs = [{ ...bandit, id: 'actor_1' }];
    const battle = buildBattleState(
      db,
      gameData.world,
      character,
      personMobs,
      'ru',
      gameData.items.items,
      [],
      gameData.battleConfig,
      0,
      [],
      undefined,
      undefined,
      undefined,
      gameData.armorSets,
      undefined,
      undefined,
      FIELD_MAP_SIZE,
    );
    battle.status = 'victory';
    battle.result = 'victory';
    battle.phase = 'finished';
    for (const p of battle.participants) {
      if (p.kind === 'mob') p.hp = 0;
    }
    battle.context.locationId = 'ash_road';
    runWithCharacter(1, () =>
      syncAfterBattle({
        db,
        state: battle,
        items: gameData.items.items,
        mobs: personMobs,
        config: gameData.battleConfig,
        levelTable: gameData.levelTable,
        world: gameData.world,
        lang: 'ru',
        rng: () => 0.5,
        perks: gameData.perks.perks,
        professions: gameData.professions.professions,
        quests: gameData.quests.quests,
        dungeons: gameData.dungeons.dungeons,
        missions: gameData.missions?.missions ?? [],
        contracts: gameData.contracts?.contracts ?? [],
        militaryRanks: gameData.militaryRanks?.ranks ?? [],
      }),
    );
    expect(isCharacterOutlaw(getCharacter(db, 1)!)).toBe(true);
    expect(listFeedEvents(db).some((event) => event.kind === 'player_kill')).toBe(true);
  });

  it('marks a simulated killer when its tick kills another agent', () => {
    ensureAgentTick(db, gameData, 1000, () => 0.9);
    const agents = listAgents(db);
    const maxId = Math.max(...agents.map((agent) => agent.id));
    const killer = agents.find(
      (agent) => agent.archetype === 'killer' && agent.id < maxId,
    )!;
    // The victim must tick after the killer, otherwise a random move can carry
    // it away from the ambush before the killer acts.
    const victim = agents.find((agent) => agent.id === maxId)!;
    for (const other of agents) {
      if (other.id === killer.id || other.id === victim.id) continue;
      other.deadAt = new Date(1000).toISOString();
      other.respawnAt = new Date(99_000_000_000).toISOString();
      saveAgent(db, other);
    }
    killer.locationId = 'ash_road';
    killer.aggression = 90;
    killer.hp = killer.hpMax;
    victim.locationId = 'ash_road';
    victim.factionId = killer.factionId ? null : 'soviet';
    victim.archetype = 'producer';
    victim.hp = 1;
    victim.hpMax = 50;
    saveAgent(db, killer);
    saveAgent(db, victim);
    ensureAgentTick(db, gameData, 1000 + AGENT_TICK_MS + 1, () => 0.1);
    const after = getAgent(db, killer.id)!;
    expect(isAgentOutlaw(after, 1000 + AGENT_TICK_MS + 1)).toBe(true);
    // 250 bots revive one by one on this tick; read enough of the chronicle
    // window to keep the earlier kill entry in view.
    expect(listFeedEvents(db, 200).some((event) => event.kind === 'agent_kill')).toBe(true);
  });

  it('marks AI bots and lets the player attack an outlaw bot without a faction penalty', async () => {
    updateCharacter(db, { id: 1, level: 10, location_id: 'ash_road' });
    ensureAgents(db, gameData, () => 0.5);
    const agents = listAgents(db);
    const target = { ...agents[0]!, factionId: 'soviet', locationId: 'ash_road' };
    saveAgent(db, target);
    const now = Date.now();
    markAgentOutlaw(db, target, now);
    const saved = getAgent(db, target.id)!;
    expect(isAgentOutlaw(saved, now)).toBe(true);

    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(agentRoutes);
    const res = await app.inject({
      method: 'POST',
      url: `/api/agents/${target.id}/attack`,
      payload: { lang: 'ru' },
    });
    expect(res.statusCode, res.body).toBe(201);
    const body = res.json();
    expect(body.outlaw).toBe(true);
    const battle = getBattle(db, body.battleId)!;
    expect(battle.context.factionVictimId).toBeUndefined();

    await app.close();
  });

  it('still attaches a faction penalty for a non-outlaw bot', async () => {
    updateCharacter(db, { id: 1, level: 10, location_id: 'ash_road' });
    ensureAgents(db, gameData, () => 0.5);
    const target = { ...listAgents(db)[0]!, factionId: 'soviet', locationId: 'ash_road', outlawUntil: null };
    saveAgent(db, target);
    const app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData as GameData);
    await app.register(agentRoutes);
    const res = await app.inject({
      method: 'POST',
      url: `/api/agents/${target.id}/attack`,
      payload: { lang: 'ru' },
    });
    expect(res.statusCode, res.body).toBe(201);
    const body = res.json();
    expect(body.outlaw).toBe(false);
    const battle = getBattle(db, body.battleId)!;
    expect(battle.context.factionVictimId).toBe('soviet');
    await app.close();
  });
});
