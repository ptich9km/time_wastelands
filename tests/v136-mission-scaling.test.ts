// v1.36: overleveled enlistment-office missions scale their monsters so every
// character level has a real office fight (and every office has a rank-0 task).

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { getMissionRunById } from '../server/game/entities/mission';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { startBattle, processBattleAction } from '../server/game/battle/service';
import { missionScaleDelta, scaleMobForMission } from '../server/game/battle/mission-scale';
import type { BattleState } from '../server/game/battle/state';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const MISSIONS = gameData.missions!.missions;
const MOBS = new Map(gameData.mobs.mobs.map((mob) => [mob.id, mob]));

let db: Database.Database;

beforeEach(() => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Шкала',
    startLocationId: 'zarya',
    items: gameData.items.items,
  });
});

afterEach(() => db.close());

function startMission(missionId: string, room = 0) {
  const mission = MISSIONS.find((entry) => entry.id === missionId)!;
  const character = getCharacter(db)!;
  db.prepare(
    `INSERT INTO mission_runs (character_id, mission_id, current_room, status)
     VALUES (?, ?, ?, 'active')`,
  ).run(character.id, mission.id, room);
  const run = db.prepare('SELECT last_insert_rowid() AS id').get() as { id: number };
  const started = startBattle({
    db,
    gameData,
    character,
    mobIds: mission.rooms[room]!.mobIds,
    lang: 'ru',
    mission: { id: mission.id, runId: run.id, room, locationId: mission.battleLocationId },
    maxMobs: 5,
  });
  if (!started.ok) throw new Error(started.error);
  return { mission, runId: run.id, state: started.state };
}

function livingMobs(state: BattleState) {
  return state.participants.filter(
    (participant) => participant.kind === 'mob' && participant.hp > 0,
  );
}

describe('v1.36 mission level scaling', () => {
  it('keeps a rank-0 office task reachable at every level in every office', () => {
    const offices = [...new Set(MISSIONS.map((mission) => mission.officeLocationId))];
    expect(offices.length).toBeGreaterThanOrEqual(4);
    for (const office of offices) {
      for (let level = 1; level <= 22; level += 1) {
        const available = MISSIONS.filter(
          (mission) =>
            mission.officeLocationId === office &&
            mission.minRank === 0 &&
            mission.minLevel <= level,
        );
        expect(
          available.length,
          `${office} at level ${level}`,
        ).toBeGreaterThan(0);
      }
    }
  });

  it('scales overleveled mission mobs and every spawned wave by the band overshoot', () => {
    updateCharacter(db, { id: 1, level: 4, location_id: 'soviet_base', money: 500 });
    const { mission, state } = startMission('clear_warehouse');
    expect(state.context.missionScaleDelta).toBe(1);
    const room0 = mission.rooms[0]!;
    const mobs0 = livingMobs(state);
    expect(mobs0).toHaveLength(room0.mobIds.length);
    for (const participant of mobs0) {
      const base = MOBS.get(participant.refId)!;
      expect(participant.mobLevel).toBe(Math.min(22, base.level + 1));
      expect(participant.hpMax).toBeGreaterThan(base.hp);
    }

    // Kill wave 0; the next room wave must carry the same scaling delta.
    const dead: BattleState = {
      ...state,
      participants: state.participants.map((participant) =>
        participant.kind === 'mob' ? { ...participant, hp: 0 } : participant,
      ),
    };
    const next = processBattleAction({
      db,
      gameData,
      state: dead,
      action: { type: 'endTurn' },
      lang: 'ru',
      rng: () => 0.9,
    });
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    expect(next.state.context.missionWave).toBe(1);
    expect(getMissionRunById(db, next.state.context.missionRunId!)?.currentRoom).toBe(1);
    const wave1 = livingMobs(next.state);
    const room1 = mission.rooms[1]!;
    expect(wave1).toHaveLength(room1.mobIds.length);
    for (const participant of wave1) {
      const base = MOBS.get(participant.refId)!;
      expect(participant.mobLevel).toBe(Math.min(22, base.level + 1));
    }
  });

  it('leaves in-band missions unchanged and caps scaling at level 22', () => {
    updateCharacter(db, { id: 1, level: 3, location_id: 'soviet_base' });
    const inBand = startMission('clear_warehouse');
    expect(inBand.state.context.missionScaleDelta).toBeUndefined();
    for (const participant of livingMobs(inBand.state)) {
      expect(participant.mobLevel).toBe(MOBS.get(participant.refId)!.level);
    }

    const delta = missionScaleDelta(
      MISSIONS.find((mission) => mission.id === 'clear_warehouse')!,
      22,
    );
    expect(delta).toBe(19);
    const base = MOBS.get('pipe_rat')!;
    const scaled = scaleMobForMission(base, delta);
    expect(scaled.level).toBe(Math.min(22, base.level + 19));
    expect(scaled.hp).toBeGreaterThan(base.hp);
    expect(scaled.attack.max).toBeGreaterThan(base.attack.max);
  });
});
