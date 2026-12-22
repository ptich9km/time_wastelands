// v0.45 P0: agent item gates, real stock/production, faction kills and ambush
// safety. These are the invariants that keep simulated players from minting
// progression gear or farming a low-level character.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { listAgents, saveAgent } from '../server/db/agent-repo';
import { getAgentItemQty } from '../server/db/agent-item-repo';
import { addReputation } from '../server/db/faction-repo';
import {
  AGENT_TICK_MS,
  agentCanOwnItem,
  agentToMob,
  canAgentAttackAgent,
  ensureAgentTick,
  rollAgentAmbush,
} from '../server/game/world/agents';
import type { WorldAgent } from '../server/db/agent-repo';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'П0-тест',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
});

afterEach(() => {
  db.close();
});

const steady = () => 0.9;

describe('v0.45 agent item gates', () => {
  it('rejects GM, faction, event-only and over-level gear', () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    const agent = listAgents(db).find((entry) => entry.archetype === 'producer')!;
    const gm = gameData.items.items.find((item) => item.id === 'gm_backpack')!;
    const faction = gameData.items.items.find((item) =>
      item.tags.some((tag) => tag.startsWith('faction:')),
    )!;
    const eventOnly = gameData.items.items.find(
      (item) =>
        (item.type === 'weapon' || item.type === 'armor') &&
        (item as { level?: number }).level !== undefined &&
        (item as { level: number }).level >= 7,
    )!;
    const overLevel = gameData.items.items.find(
      (item) =>
        item.type === 'weapon' &&
        (item.requirements as { level?: number }).level !== undefined &&
        (item.requirements as { level: number }).level > agent.level,
    )!;
    expect(agentCanOwnItem(agent, gm)).toBe(false);
    expect(agentCanOwnItem(agent, faction)).toBe(false);
    expect(agentCanOwnItem(agent, eventOnly)).toBe(false);
    expect(agentCanOwnItem(agent, overLevel)).toBe(false);
    expect(agentCanOwnItem(agent, gameData.items.items.find((item) => item.id === 'medkit')!)).toBe(true);
  });

  it('never puts an over-level or faction weapon into a real battle', () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    for (const agent of listAgents(db)) {
      const mob = agentToMob(agent, gameData.items.items);
      const weapon =
        mob.equipment?.weaponId === undefined || mob.equipment.weaponId === null
          ? null
          : gameData.items.items.find((item) => item.id === mob.equipment!.weaponId);
      if (!weapon) continue;
      expect((weapon.requirements as { level?: number }).level ?? 1).toBeLessThanOrEqual(agent.level);
      expect(weapon.tags.some((tag) => tag.startsWith('faction:'))).toBe(false);
      expect(weapon.tags.includes('gm')).toBe(false);
    }
  });
});

describe('v0.45 agent stock and production', () => {
  it('consumes real inputs before producing and keeps a unit for trade', () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    const producer = listAgents(db).find((entry) => entry.archetype === 'producer')!;
    expect(getAgentItemQty(db, producer.id, 'scrap_metal')).toBe(8);
    expect(getAgentItemQty(db, producer.id, 'polymer')).toBe(4);
    ensureAgentTick(db, gameData, 1_000 + AGENT_TICK_MS + 1, () => 0.01);
    // v0.50: production follows real recipes, so the exact inputs depend on the
    // chosen recipe; at least one resource must be consumed.
    expect(
      getAgentItemQty(db, producer.id, 'scrap_metal') < 8 ||
        getAgentItemQty(db, producer.id, 'polymer') < 4,
    ).toBe(true);
  });
});

describe('v0.45 faction and ambush safety', () => {
  it('does not let an agent attack its own faction and keeps civilians peaceful', () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    const agents = listAgents(db);
    const first = agents.find((agent) => agent.factionId !== null)!;
    const second = agents.find((agent) => agent.id !== first.id)!;
    const own: WorldAgent = { ...second, factionId: first.factionId };
    const foreign: WorldAgent = { ...second, factionId: first.factionId === 'soviet' ? null : 'soviet' };
    expect(canAgentAttackAgent(first, first)).toBe(false);
    expect(canAgentAttackAgent(first, own)).toBe(false);
    expect(canAgentAttackAgent(first, foreign)).toBe(true);
    // v1.72: two civilians never fight each other.
    const civilianA = agents.find((agent) => agent.role === 'civilian')!;
    const civilianB = agents.find(
      (agent) => agent.role === 'civilian' && agent.id !== civilianA.id,
    )!;
    expect(canAgentAttackAgent(civilianA, civilianB)).toBe(false);
  });

  it('lets a high-level killer ambush a low-level character but keeps a cooldown', () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    const killer = listAgents(db).find(
      (agent) => agent.archetype === 'killer' && agent.factionId !== null,
    )!;
    killer.level = 20;
    saveAgent(db, killer);
    // Keep only this killer active in the location so the cooldown check is
    // unambiguous; other killers may otherwise pick the same character.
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
    // v1.72: the level rule compares the leader with the player. A level-20
    // leader may strike a level-1 character even without a pack.
    const first = rollAgentAmbush(db, killer.locationId, () => 0, 1, 1, 1);
    expect(first).not.toBeNull();
    // ...but the same agent/character pair is cooled down.
    expect(rollAgentAmbush(db, killer.locationId, () => 0, 1, 1, 1)).toBeNull();
    // A different character is not blocked by that pair's cooldown.
    expect(rollAgentAmbush(db, killer.locationId, () => 0, 2, 1, 1)).not.toBeNull();
  });

  it('lets an outlaw ambush without reputation or a level check', () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    const outlaw = listAgents(db).find(
      (agent) => agent.archetype === 'killer' && agent.factionId === null,
    )!;
    expect(outlaw.aggression).toBeGreaterThanOrEqual(50);
    outlaw.level = 20;
    saveAgent(db, outlaw);
    expect(rollAgentAmbush(db, outlaw.locationId, () => 0, 77, 1, 20)).not.toBeNull();
  });

  it('regenerates a wounded agent in a city', () => {
    ensureAgentTick(db, gameData, 1_000, steady);
    const producer = listAgents(db).find(
      (agent) => agent.archetype === 'producer' && agent.deadAt === null,
    )!;
    producer.hp = 1;
    saveAgent(db, producer);
    ensureAgentTick(db, gameData, 1_000 + AGENT_TICK_MS + 1, steady);
    expect(listAgents(db).find((agent) => agent.id === producer.id)!.hp).toBe(producer.hpMax);
  });
});
