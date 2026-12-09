// v0.30: mission level bands and profession starter missions.
//
// The enlistment office must cover the whole character ladder in four bands
// (1-3, 4-6, 7-12, 13-22), every room enemy must belong to its mission band,
// and each ordinary profession gets a one-room starter contract.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { loadGameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);

const MISSIONS = gameData.missions!.missions;
const MOB_LEVELS = new Map(gameData.mobs.mobs.map((mob) => [mob.id, mob.level]));

const BANDS: Array<[number, number]> = [
  [1, 3],
  [4, 6],
  [7, 12],
  [13, 22],
];

/** Starter mission per ordinary profession (`psionik` is psi-only). */
const PROFESSION_STARTERS: Record<string, string> = {
  engineer: 'start_engineer_repair',
  medic: 'start_medic_shift',
  mercenary: 'start_mercenary_patrol',
  scavenger: 'start_scavenger_ruins',
  stalker: 'start_stalker_trail',
  trader: 'start_trader_delivery',
};

function missionsInBand([minLevel, maxLevel]: [number, number]) {
  return MISSIONS.filter(
    (mission) => mission.minLevel === minLevel && mission.maxLevel === maxLevel,
  );
}

describe('v0.30 mission bands', () => {
  it('covers the ladder with four non-empty bands', () => {
    for (const band of BANDS) {
      expect(missionsInBand(band).length, `band ${band.join('-')}`).toBeGreaterThan(0);
    }
  });

  it('ends the ladder at character level 22', () => {
    expect(Math.max(...MISSIONS.map((mission) => mission.maxLevel))).toBe(22);
  });

  it('uses only mobs that fit the mission band', () => {
    const offenders: string[] = [];
    for (const mission of MISSIONS) {
      for (const room of mission.rooms) {
        for (const mobId of room.mobIds) {
          const level = MOB_LEVELS.get(mobId);
          if (level === undefined || level < mission.minLevel || level > mission.maxLevel) {
            offenders.push(
              `${mission.id}: ${mobId} (level ${level ?? '?'}) outside ${mission.minLevel}-${mission.maxLevel}`,
            );
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('keeps a rank-0 entry in the first band and never lowers the rank later', () => {
    const first = missionsInBand(BANDS[0]);
    expect(first.some((mission) => mission.minRank === 0)).toBe(true);
    let previous = 0;
    for (const band of BANDS) {
      const floor = Math.min(...missionsInBand(band).map((mission) => mission.minRank));
      expect(floor, `band ${band.join('-')}`).toBeGreaterThanOrEqual(previous);
      previous = floor;
    }
  });

  it('gives every ordinary profession a one-room starter mission', () => {
    const ordinary = gameData.professions.professions
      .map((profession) => profession.id)
      .filter((id) => id !== 'psionik');
    expect(ordinary.sort()).toEqual(Object.keys(PROFESSION_STARTERS).sort());

    for (const [professionId, missionId] of Object.entries(PROFESSION_STARTERS)) {
      const mission = MISSIONS.find((entry) => entry.id === missionId);
      expect(mission, `${professionId} starter`).toBeTruthy();
      if (!mission) continue;
      expect(mission.rooms, mission.id).toHaveLength(1);
      expect(mission.minLevel, mission.id).toBe(1);
      expect(mission.maxLevel, mission.id).toBe(3);
      expect(mission.minRank, mission.id).toBe(0);
      expect(mission.fee, mission.id).toBeLessThanOrEqual(20);
      expect(mission.rewards.money, mission.id).toBeGreaterThan(0);
      expect(mission.rewards.items.length, mission.id).toBeGreaterThan(0);
    }
  });
});
