// v1.57: all NPCs use the player stat-derived formulas.
//
// HP: hpMax = calcHpMax(end) + hpBonus, with hpBonus chosen so every existing
// HP reading stayed unchanged. AP: apMax = calcApMax(end) = 15 + 2*end.
// END is picked by level band and combat role; NPCs may spend their AP on
// multiple actions per turn.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { createCharacter } from '../server/game/entities/character';
import { calcApMax, calcHpMax } from '../server/game/entities/derived-formulas';
import {
  mobNpcApMax,
  mobNpcHpMax,
  npcEndForLevel,
  npcHpBonus,
} from '../server/game/entities/npc-stats';
import { buildMobParticipant } from '../server/game/battle/start';
import { scaleMobForMission } from '../server/game/battle/mission-scale';
import { scaleMobForMine } from '../server/game/battle/mine';
import { scalePatrolMob, getPatrolMob } from '../server/game/entities/faction';
import { applyElite, applyGolden } from '../server/game/world/spawn';
import { spawnConfigGolden } from '../server/schemas/battle_config';
import { ensureLocationActors, getLocationActors, actorToMob } from '../server/game/entities/location-actor';
import { ensureAgents, agentToMob } from '../server/game/world/agents';
import { listAgents } from '../server/db/agent-repo';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
setI18n(loadI18n(path.join(ROOT, 'data')));
const mobs = gameData.mobs.mobs;
const byId = new Map(mobs.map((mob) => [mob.id, mob]));

// Snapshot of every HP value before the v1.57 stats migration.
const OLD_HP: Record<string, number> = {
  pipe_rat: 22, ash_dog: 22, spore_youth: 28, rust_digger: 30,
  rot_walker: 40, rat_elder: 35, bandit_scout: 26, bandit_brute: 55,
  bandit_shooter: 34, spore_shooter: 42, spore_hound: 48, spore_priest: 60,
  rust_hulk: 90, gray_widow: 32, cave_bat: 50, spore_wolf: 65,
  mutated_bear: 100, marauder: 55, cultist: 60, bandit_leader: 120,
  spore_shaman: 55, spore_brute: 95, spore_titan: 200, plague_hound: 70,
  robot_arduino: 36, robot_stm32: 46, robot_repka_pi: 42, robot_orange_pi: 56,
  robot_raspberry_pi: 64, robot_integral: 84, bandit_veteran: 250, bandit_marksman: 320,
  spore_horror: 250, dire_wolf: 250, robot_guardian: 320, spore_reaper: 383,
  mutant_wolf: 383, bandit_warlord: 447, robot_war_machine: 447, bear_alpha: 478,
  spore_colossus: 510, bandit_overlord: 573, robot_titan: 573, dire_alpha: 605,
  spore_leviathan: 637, bandit_apex: 700, robot_annihilator: 700, spore_god: 700,
  cinder_dog: 352, steel_ripper: 400, spore_stalker: 542, rust_titan: 668,
  plague_wraith: 700, rad_slug: 46, tunnel_worm: 70, scrap_drone: 42,
  ghoul_stalker: 78, hive_matriarch: 415,
};

describe('v1.57 data mobs: stats derive HP and AP', () => {
  it('keeps every HP reading and carries a consistent hpBonus', () => {
    expect(mobs).toHaveLength(58);
    for (const mob of mobs) {
      expect(mob.hp, mob.id).toBe(OLD_HP[mob.id]);
      expect(mob.hpBonus, mob.id).toBeTypeOf('number');
      expect(mob.hp, mob.id).toBe(calcHpMax(mob.stats.end) + mob.hpBonus!);
      expect(mobNpcHpMax(mob), mob.id).toBe(OLD_HP[mob.id]);
    }
  });

  it('derives AP from END with the player formula', () => {
    for (const mob of mobs) {
      expect(mobNpcApMax(mob), mob.id).toBe(calcApMax(mob.stats.end));
      expect(mobNpcApMax(mob), mob.id).toBeGreaterThanOrEqual(17);
      expect(mobNpcApMax(mob), mob.id).toBeLessThanOrEqual(31);
    }
    expect(mobNpcApMax(byId.get('pipe_rat')!)).toBe(17);
    expect(mobNpcApMax(byId.get('bandit_brute')!)).toBe(21);
    expect(mobNpcApMax(byId.get('bandit_leader')!)).toBe(23);
    expect(mobNpcApMax(byId.get('spore_god')!)).toBe(31);
  });

  it('assigns END by level band and combat role', () => {
    expect(npcEndForLevel(1)).toBe(1);
    expect(npcEndForLevel(4)).toBe(2);
    expect(npcEndForLevel(7)).toBe(3);
    expect(npcEndForLevel(10)).toBe(4);
    expect(npcEndForLevel(15)).toBe(5);
    expect(npcEndForLevel(20)).toBe(6);
    expect(npcEndForLevel(25)).toBe(7);
    // Role shifts by one step: brutes/bosses tougher, pack mobs softer.
    expect(npcEndForLevel(7, 'boss')).toBe(4);
    expect(npcEndForLevel(7, 'brute')).toBe(4);
    expect(npcEndForLevel(10, 'fragile')).toBe(3);
    expect(byId.get('pipe_rat')!.stats.end).toBe(1); // fragile pack lvl 1 -> 1
    expect(byId.get('bandit_brute')!.stats.end).toBe(3); // brute lvl 4 -> 3
    expect(byId.get('spore_titan')!.stats.end).toBe(4); // boss lvl 8 -> 4
    expect(byId.get('spore_god')!.stats.end).toBe(8); // boss lvl 25 -> 8
  });

  it('builds battle participants with derived HP and AP', () => {
    const rat = byId.get('pipe_rat')!;
    const participant = buildMobParticipant(rat, 'mob_1', { q: 1, r: 1 });
    expect(participant.hp).toBe(22);
    expect(participant.hpMax).toBe(22);
    expect(participant.ap).toBe(17);
    expect(participant.apMax).toBe(17);
    expect(participant.stats.end).toBe(1);
  });

  it('elite and golden multipliers keep HP and hpBonus consistent', () => {
    const brute = byId.get('bandit_brute')!;
    const elite = applyElite(brute, true);
    expect(elite.hp).toBe(110);
    expect(elite.hp).toBe(calcHpMax(elite.stats.end) + elite.hpBonus!);
    const goldenConfig = spawnConfigGolden(gameData.battleConfig.spawn);
    const golden = applyGolden(brute, true, goldenConfig);
    expect(golden.hp).toBe(110);
    expect(golden.hp).toBe(calcHpMax(golden.stats.end) + golden.hpBonus!);
  });

  it('patrol, mission and mine scaling preserve HP curves and re-derive END/AP', () => {
    const patrol = getPatrolMob('soviet_patrol')!;
    expect(patrol.hp).toBe(70);
    expect(patrol.hp).toBe(calcHpMax(patrol.stats.end) + patrol.hpBonus!);
    expect(mobNpcApMax(patrol)).toBe(calcApMax(npcEndForLevel(4)));
    const scaled = scalePatrolMob(patrol, 22);
    expect(scaled.level).toBe(22);
    expect(scaled.hp).toBe(Math.round(70 * (22 / 4) ** 1.15));
    expect(scaled.hp).toBe(calcHpMax(scaled.stats.end) + scaled.hpBonus!);
    expect(scaled.stats.end).toBe(npcEndForLevel(22));

    const mission = scaleMobForMission(byId.get('bandit_scout')!, 10);
    expect(mission.level).toBe(12);
    expect(mission.hp).toBe(calcHpMax(mission.stats.end) + mission.hpBonus!);
    expect(mobNpcApMax(mission)).toBe(calcApMax(npcEndForLevel(12)));

    const mineDef = gameData.dungeons.dungeons.find((d) => d.mine)!.mine!;
    const mined = scaleMobForMine(byId.get('bandit_scout')!, 5, mineDef);
    expect(mined.hp).toBeGreaterThanOrEqual(1);
    expect(mined.hp).toBe(calcHpMax(mined.stats.end) + mined.hpBonus!);
    expect(mined.stats.end).toBeLessThanOrEqual(8);
  });
});

describe('v1.57 generated NPCs: actors and agents', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = openDb(':memory:');
    createCharacter(db, {
      name: 'Статист',
      startLocationId: 'zarya',
      items: gameData.items.items,
    });
  });
  afterEach(() => db.close());

  it('location actors keep their old HP and derive AP from END', () => {
    ensureLocationActors(
      db,
      gameData.world,
      { id: 1, name: 'Статист', level: 1, location_id: 'zarya' } as never,
      gameData.items.items,
    );
    const actors = getLocationActors(db, 'zarya');
    expect(actors.length).toBeGreaterThan(0);
    for (const actor of actors) {
      const mob = actorToMob(actor, gameData.items.items);
      expect(mob.hp, actor.nameKey).toBe(actor.hp);
      expect(mob.hp, actor.nameKey).toBe(calcHpMax(mob.stats.end) + mob.hpBonus!);
      expect(mobNpcApMax(mob), actor.nameKey).toBe(calcApMax(mob.stats.end));
      expect(mob.stats.end, actor.nameKey).toBeLessThanOrEqual(8);
    }
  });

  it('AI agents keep 40 + 10*level HP and derive AP from END', () => {
    ensureAgents(db, gameData, () => 0.5);
    const agents = listAgents(db);
    expect(agents.length).toBeGreaterThan(0);
    for (const agent of agents.slice(0, 30)) {
      const mob = agentToMob(agent, gameData.items.items);
      expect(mob.hp, agent.nameKey).toBe(40 + agent.level * 10);
      expect(mob.hp, agent.nameKey).toBe(calcHpMax(mob.stats.end) + mob.hpBonus!);
      expect(mobNpcApMax(mob), agent.nameKey).toBe(calcApMax(mob.stats.end));
      expect(mob.hpBonus, agent.nameKey).toBe(npcHpBonus(mob.hp, mob.stats.end));
    }
  });
});
