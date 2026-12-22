// v1.72: faction minority, civilian peace, and the ambush level rule.
//
// The cast is 13 faction citizens (10 producers + 3 veterans) out of 125;
// every other bot is a neutral civilian that never fights another civilian.
// A leader at or above the player's level may strike alone; a weaker leader
// needs a pack of at least two.

import { beforeEach, describe, expect, it } from 'vitest';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import {
  AGENT_COUNT,
  agentAmbushPackSize,
  agentBattlePack,
  canAgentAttackAgent,
  ensureAgentTick,
  ensureAgents,
  ensureFactionPatrols,
  rollAgentAmbush,
  seededAgentFaction,
  seededAgentRole,
} from '../server/game/world/agents';
import { listAgents, saveAgent } from '../server/db/agent-repo';
import { addReputation } from '../server/db/faction-repo';
import { createCharacter } from '../server/game/entities/character';

const gameData = loadGameData('./data');
setI18n(loadI18n('./data'));

let db: ReturnType<typeof openDb>;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Тест-Роли',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
    newGame: true,
  });
});

describe('v1.72 seeded roles', () => {
  it('seeds a 10% faction minority and 90% civilians', () => {
    ensureAgents(db, gameData, () => 0.5);
    const agents = listAgents(db);
    expect(agents).toHaveLength(AGENT_COUNT);
    const faction = agents.filter((agent) => agent.factionId !== null);
    expect(faction).toHaveLength(13);
    expect(agents.filter((agent) => agent.role === 'trader')).toHaveLength(10);
    expect(agents.filter((agent) => agent.role === 'veteran')).toHaveLength(3);
    expect(agents.filter((agent) => agent.role === 'civilian')).toHaveLength(112);
    // Producers are always faction traders.
    for (const producer of agents.filter((agent) => agent.archetype === 'producer')) {
      expect(producer.role).toBe('trader');
      expect(producer.factionId).not.toBeNull();
    }
  });

  it('seeds 64 faction patrol bots in 4 factions x 4 groups x 4 bots', () => {
    ensureFactionPatrols(db, gameData, () => 0.5);
    const patrols = listAgents(db).filter((agent) => agent.role === 'patrol');
    expect(patrols).toHaveLength(64);
    const byFaction = new Map<string, number>();
    for (const patrol of patrols) {
      expect(patrol.factionId).not.toBeNull();
      byFaction.set(patrol.factionId!, (byFaction.get(patrol.factionId!) ?? 0) + 1);
    }
    expect(new Set(byFaction.keys())).toEqual(new Set(['soviet', 'usa', 'europe', 'china']));
    for (const count of byFaction.values()) expect(count).toBe(16);
  });

  it('keeps one patrol group at or one step from its capital', () => {
    ensureFactionPatrols(db, gameData, () => 0.5);
    const byId = new Map(gameData.world.locations.map((loc) => [loc.id, loc]));
    const patrols = listAgents(db).filter((agent) => agent.role === 'patrol');
    for (const factionId of ['soviet', 'usa', 'europe', 'china']) {
      const base = gameData.world.locations.find((loc) => loc.factionBase === factionId)!;
      const capitals = patrols.filter(
        (patrol) => patrol.factionId === factionId && patrol.homeId === base.id,
      );
      expect(capitals.length).toBeGreaterThan(0);
      void byId;
    }
  });


  it('keeps producers as faction traders and the killer block as civilians', () => {
    expect(seededAgentRole(0, 'producer')).toBe('trader');
    expect(seededAgentRole(5, 'producer')).toBe('trader');
    // Killer block starts at index 50; the first three are veterans.
    expect(seededAgentRole(50, 'killer')).toBe('veteran');
    expect(seededAgentRole(52, 'killer')).toBe('veteran');
    expect(seededAgentRole(53, 'killer')).toBe('civilian');
    expect(seededAgentRole(60, 'miner')).toBe('civilian');
  });

  it('borrows a faction for citizens of the neutral city', () => {
    expect(seededAgentFaction('trader', 'usa')).toBe('usa');
    expect(seededAgentFaction('trader', null, ['usa', 'europe'])).toBe('usa');
    expect(seededAgentFaction('civilian', 'usa')).toBeNull();
    expect(seededAgentFaction('patrol', 'usa')).toBeNull();
  });
});

describe('v1.72 civilian peace', () => {
  it('never lets two civilians fight each other', () => {
    ensureAgents(db, gameData, () => 0.5);
    const civilians = listAgents(db).filter((agent) => agent.role === 'civilian');
    expect(civilians.length).toBeGreaterThan(2);
    expect(canAgentAttackAgent(civilians[0]!, civilians[1]!)).toBe(false);
    // A civilian may still turn on a faction bot.
    const faction = listAgents(db).find((agent) => agent.role === 'trader')!;
    expect(canAgentAttackAgent(civilians[0]!, faction)).toBe(true);
  });
});

describe('v1.72 ambush level rule', () => {
  /** Kills every hostile-capable bot in the location except the chosen one. */
  function isolate(killerId: number): void {
    for (const other of listAgents(db)) {
      if (other.id === killerId) continue;
      if (other.archetype !== 'killer' && other.role !== 'patrol') continue;
      other.deadAt = new Date().toISOString();
      saveAgent(db, other);
    }
  }

  it('lets a leader at or above the player level attack alone', () => {
    ensureAgentTick(db, gameData, 1_000, () => 0.5);
    const killer = listAgents(db).find((agent) => agent.role === 'veteran')!;
    killer.level = 12;
    saveAgent(db, killer);
    isolate(killer.id);
    addReputation(db, killer.factionId!, -40);
    const ambush = rollAgentAmbush(db, killer.locationId, () => 0, 1, 1, 12);
    expect(ambush?.id).toBe(killer.id);
  });

  it('blocks a lone weaker leader from attacking', () => {
    ensureAgentTick(db, gameData, 1_000, () => 0.5);
    const killer = listAgents(db).find((agent) => agent.role === 'veteran')!;
    killer.level = 5;
    saveAgent(db, killer);
    isolate(killer.id);
    addReputation(db, killer.factionId!, -40);
    expect(agentAmbushPackSize(db, killer)).toBe(1);
    expect(rollAgentAmbush(db, killer.locationId, () => 0, 1, 1, 20)).toBeNull();
  });

  it('lets a weaker leader attack with a pack of two', () => {
    ensureAgentTick(db, gameData, 1_000, () => 0.5);
    const killers = listAgents(db).filter((agent) => agent.role === 'veteran');
    expect(killers.length).toBeGreaterThanOrEqual(2);
    const [leader, mate] = killers;
    leader!.level = 5;
    saveAgent(db, leader!);
    mate!.level = 5;
    mate!.locationId = leader!.locationId;
    saveAgent(db, mate!);
    for (const other of listAgents(db)) {
      if (other.id === leader!.id || other.id === mate!.id) continue;
      if (other.locationId !== leader!.locationId) continue;
      if (other.archetype !== 'killer' && other.role !== 'patrol') continue;
      other.deadAt = new Date().toISOString();
      saveAgent(db, other);
    }
    addReputation(db, leader!.factionId!, -40);
    expect(agentBattlePack(db, leader!).length).toBeGreaterThanOrEqual(2);
    expect(rollAgentAmbush(db, leader!.locationId, () => 0, 1, 1, 20)).not.toBeNull();
  });

  it('keeps the old behaviour when the player level is unknown', () => {
    ensureAgentTick(db, gameData, 1_000, () => 0.5);
    const killer = listAgents(db).find((agent) => agent.role === 'veteran')!;
    killer.level = 3;
    saveAgent(db, killer);
    isolate(killer.id);
    addReputation(db, killer.factionId!, -40);
    // No characterLevel argument: the old path still returns the leader.
    expect(rollAgentAmbush(db, killer.locationId, () => 0, 1)).not.toBeNull();
  });
});
