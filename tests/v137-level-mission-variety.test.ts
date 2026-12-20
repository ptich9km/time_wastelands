// v1.37: 66 generated level missions (3 per level 1-22) with randomized NPC
// rosters and counts per mission run.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';
import { missionRoomMobIds } from '../server/game/battle/mission-random';

const gameData = loadGameData(path.resolve(__dirname, '..', 'data'));
const MISSIONS = gameData.missions!.missions;
const GENERATED = MISSIONS.filter((mission) => mission.randomized === true);
const MOBS = new Map(gameData.mobs.mobs.map((mob) => [mob.id, mob]));

describe('v1.37 generated enlistment-office missions', () => {
  it('adds 3 generated missions for every character level 1-22', () => {
    expect(GENERATED).toHaveLength(66);
    for (let level = 1; level <= 22; level += 1) {
      const atLevel = GENERATED.filter(
        (mission) => mission.minLevel === level && mission.maxLevel === level,
      );
      expect(atLevel, `level ${level}`).toHaveLength(3);
      for (const mission of atLevel) {
        expect(mission.rooms.length).toBeGreaterThanOrEqual(2);
        expect(mission.rooms.length).toBeLessThanOrEqual(4);
        for (const room of mission.rooms) {
          expect(room.mobIds.length).toBeGreaterThanOrEqual(1);
          expect(room.mobIds.length).toBeLessThanOrEqual(5);
          for (const mobId of room.mobIds) {
            expect(MOBS.get(mobId)?.level, `${mission.id}:${mobId}`).toBe(level);
          }
        }
      }
    }
  });

  it('rolls a random roster and count per run while staying stable for one run', () => {
    const mission = GENERATED.find(
      (entry) => entry.minLevel === 4 && entry.rooms.length >= 2,
    )!;
    const first = missionRoomMobIds({
      gameData,
      mission,
      runId: 101,
      roomIndex: 0,
    });
    expect(
      missionRoomMobIds({ gameData, mission, runId: 101, roomIndex: 0 }),
    ).toEqual(first);
    const variants = new Set<string>();
    const counts = new Set<number>();
    for (let runId = 1; runId <= 24; runId += 1) {
      const room = missionRoomMobIds({
        gameData,
        mission,
        runId,
        roomIndex: 0,
      });
      expect(room.length).toBeGreaterThanOrEqual(1);
      expect(room.length).toBeLessThanOrEqual(4);
      for (const mobId of room) {
        expect(Math.abs((MOBS.get(mobId)?.level ?? 0) - 4)).toBeLessThanOrEqual(1);
      }
      variants.add(room.join(','));
      counts.add(room.length);
    }
    expect(variants.size).toBeGreaterThan(1);
    expect(counts.size).toBeGreaterThan(1);
  });

  it('keeps an assassinate target in the final room and varies pack sizes', () => {
    const mission = GENERATED.find(
      (entry) => entry.objective?.type === 'assassinate',
    )!;
    expect(mission).toBeTruthy();
    const target = mission.objective!.targetMobId!;
    for (let runId = 1; runId <= 12; runId += 1) {
      const lastRoom = missionRoomMobIds({
        gameData,
        mission,
        runId,
        roomIndex: mission.rooms.length - 1,
      });
      expect(lastRoom).toContain(target);
    }
    const singlePool = GENERATED.find(
      (entry) => gameData.mobs.mobs.filter((mob) => mob.level === entry.minLevel).length === 1,
    )!;
    expect(singlePool).toBeTruthy();
    const counts = new Set<number>();
    for (let runId = 1; runId <= 16; runId += 1) {
      const room = missionRoomMobIds({
        gameData,
        mission: singlePool,
        runId,
        roomIndex: 0,
      });
      expect(room.length).toBeLessThanOrEqual(5);
      counts.add(room.length);
    }
    expect(counts.size).toBeGreaterThan(1);
  });
});
