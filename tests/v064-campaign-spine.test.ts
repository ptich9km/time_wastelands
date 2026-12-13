// v0.64: campaign spine 9-22. These quests are the reason to keep playing
// after the level-8 story; the test pins the chain and the i18n coverage so a
// future data pass cannot silently drop the high-level content.

import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { crossValidate, loadGameData } from '../server/schemas/loader';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const quests = gameData.quests.quests;
const byId = new Map(quests.map((quest) => [quest.id, quest]));

const SPINE = [
  'facility_signal',
  'facility_guardians',
  'facility_core',
  'facility_truth',
  'quarry_tracks',
  'quarry_hunt',
  'quarry_supply',
  'quarry_oath',
  'sunken_call',
  'sunken_leviathan',
  'hell_gate_open',
  'hell_gate_final',
];

function previousOf(id: string): string[] {
  return byId.get(id)?.requirements.previousQuests ?? [];
}

describe('v0.64 campaign spine', () => {
  it('keeps every data reference valid', () => {
    expect(() => crossValidate(gameData)).not.toThrow();
  });

  it('has a continuous chain from the level-8 story to the level-22 finale', () => {
    expect(previousOf('facility_signal')).toContain('truth_of_silent_hour');
    for (let index = 1; index < SPINE.length; index += 1) {
      expect(previousOf(SPINE[index]!)).toContain(SPINE[index - 1]);
    }
    const finale = byId.get('hell_gate_final')!;
    expect(finale.requirements.level).toBe(22);
  });

  it('raises the level requirement along the chain', () => {
    let previous = 8;
    for (const id of SPINE) {
      const quest = byId.get(id)!;
      const level = quest.requirements.level ?? 1;
      expect(level).toBeGreaterThanOrEqual(previous);
      previous = level;
    }
    expect(previous).toBe(22);
  });

  it('gives every high-level quest a giver, objectives and text', () => {
    for (const id of SPINE) {
      const quest = byId.get(id)!;
      expect(quest.objectives.length).toBeGreaterThanOrEqual(1);
      expect(gameData.npcs.npcs.some((npc) => npc.id === quest.giverNpcId)).toBe(
        true,
      );
      for (const lang of ['ru', 'en'] as const) {
        const dict = gameData.i18n[lang];
        expect(dict[quest.nameKey]).toBeTruthy();
        expect(dict[quest.descriptionKey]).toBeTruthy();
        for (const objective of quest.objectives) {
          expect(dict[objective.descriptionKey]).toBeTruthy();
        }
      }
    }
  });

  it('covers the 9-22 bands instead of stopping at level 8', () => {
    const levels = quests
      .map((quest) => quest.requirements.level ?? 1)
      .filter((level) => level >= 9)
      .sort((a, b) => a - b);
    expect(levels.length).toBeGreaterThanOrEqual(12);
    expect(levels.some((level) => level >= 9 && level <= 12)).toBe(true);
    expect(levels.some((level) => level >= 13 && level <= 17)).toBe(true);
    expect(levels.some((level) => level >= 18 && level <= 22)).toBe(true);
  });
});
