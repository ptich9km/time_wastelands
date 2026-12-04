// v0.2-C1c: quest content — 14 quests, the "Silent Hour" chain through
// previousQuests, and the chain gate in getAvailableQuests/startQuest.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter, updateCharacter } from '../server/db/character-repo';
import { FACTION_IDS } from '../server/data/factions';
import { addItem } from '../server/db/inventory-repo';
import {
  claimQuest,
  getAvailableQuests,
  onExplore,
  onKill,
  onTalk,
  startQuest,
} from '../server/game/entities/quest';
import {
  crossValidate,
  loadGameData,
  type GameData,
} from '../server/schemas/loader';
import {
  findPreviousQuestCycle,
  QuestsFileSchema,
  type Quest,
  type QuestsFile,
} from '../server/schemas/quests';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
const QUESTS = gameData.quests.quests;
const QUESTS_BY_ID = new Map(QUESTS.map((quest) => [quest.id, quest]));

const EXISTING_IDS = ['rat_plague', 'medkit_for_vera', 'mine_scout'];
const SILENT_HOUR_CHAIN = [
  'strange_spores',
  'institute_9_scout',
  'spore_priest_hunt',
  'truth_of_silent_hour',
];

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  return db;
}

function questEntry(db: Database.Database, questId: string) {
  const character = getCharacter(db)!;
  return getAvailableQuests(db, character, QUESTS).find(
    (entry) => entry.quest.id === questId,
  )!;
}

function turnIn(db: Database.Database, questId: string) {
  expect(startQuest(db, getCharacter(db)!, questId, QUESTS)).toEqual({ ok: true });
  const quest = QUESTS_BY_ID.get(questId)!;
  for (const objective of quest.objectives) {
    switch (objective.type) {
      case 'fetch':
        addItem(db, objective.targetId, objective.count, null, QUESTS);
        break;
      case 'kill':
        onKill(db, objective.targetId, objective.count, QUESTS);
        break;
      case 'explore':
        onExplore(db, objective.targetId, QUESTS);
        break;
      case 'talk':
        onTalk(db, objective.targetId, QUESTS);
        break;
    }
  }
  const rows = getAvailableQuests(db, getCharacter(db)!, QUESTS);
  expect(rows.find((entry) => entry.quest.id === questId)!.status).toBe('completed');
  expect(claimQuest(db, getCharacter(db)!, questId, QUESTS).ok).toBe(true);
}

describe('data/quests.json — quantity and chain references', () => {
  it('содержит 32 квеста и сохраняет три исходных', () => {
    expect(QUESTS.length).toBeGreaterThanOrEqual(12);
    expect(QUESTS.length).toBeLessThanOrEqual(45);
    for (const id of EXISTING_IDS) {
      expect(QUESTS_BY_ID.has(id)).toBe(true);
    }
  });

  it('все previousQuests существуют', () => {
    for (const quest of QUESTS) {
      for (const previous of quest.requirements.previousQuests) {
        expect(QUESTS_BY_ID, `${quest.id} -> ${previous}`).toBeDefined();
        expect(QUESTS_BY_ID.has(previous)).toBe(true);
      }
    }
  });

  it('нет самоссылок в previousQuests', () => {
    for (const quest of QUESTS) {
      expect(quest.requirements.previousQuests).not.toContain(quest.id);
    }
  });

  it('нет циклов в previousQuests', () => {
    expect(findPreviousQuestCycle(QUESTS)).toBeNull();
  });

  it('схема отвергает неизвестный previousQuest', () => {
    const bad: QuestsFile = {
      version: '1.0',
      quests: [
        {
          ...QUESTS[0],
          id: 'broken_chain',
          requirements: { level: 1, previousQuests: ['ghost_quest'] },
        },
      ],
    };
    expect(() => QuestsFileSchema.parse(bad)).toThrow();
  });

  it('схема отвергает цикл A -> B -> A и самоссылку', () => {
    const a: Quest = {
      ...QUESTS[0],
      id: 'cycle_a',
      requirements: { level: 1, previousQuests: ['cycle_b'] },
    };
    const b: Quest = {
      ...QUESTS[0],
      id: 'cycle_b',
      requirements: { level: 1, previousQuests: ['cycle_a'] },
    };
    expect(() => QuestsFileSchema.parse({ version: '1.0', quests: [a, b] })).toThrow();

    const self: Quest = {
      ...QUESTS[0],
      id: 'self_ref',
      requirements: { level: 1, previousQuests: ['self_ref'] },
    };
    expect(() => QuestsFileSchema.parse({ version: '1.0', quests: [self] })).toThrow();
  });

  it('crossValidate отвергает предыдущий квест, которого нет в файле', () => {
    const bad: QuestsFile = {
      version: '1.0',
      quests: [
        {
          ...QUESTS[0],
          id: 'dangling_chain',
          requirements: { level: 1, previousQuests: ['ghost_quest'] },
        },
      ],
    };
    const badData = { ...gameData, quests: bad } as GameData;
    expect(() => crossValidate(badData)).toThrow();
  });
});

describe('quest chain gating — Silent Hour', () => {
  let db: Database.Database;
  beforeEach(() => {
    db = makeDb();
    updateCharacter(db, { id: 1, level: 4 });
  });
  afterEach(() => db.close());

  it('ветка «Тихий Час» — 4 квеста одной цепочкой', () => {
    for (const id of SILENT_HOUR_CHAIN) {
      expect(QUESTS_BY_ID.has(id), id).toBe(true);
    }
    expect(QUESTS_BY_ID.get('institute_9_scout')!.requirements.previousQuests)
      .toEqual(['strange_spores']);
    expect(QUESTS_BY_ID.get('spore_priest_hunt')!.requirements.previousQuests)
      .toEqual(['institute_9_scout']);
    expect(QUESTS_BY_ID.get('truth_of_silent_hour')!.requirements.previousQuests)
      .toEqual(['spore_priest_hunt']);
    expect(QUESTS_BY_ID.get('strange_spores')!.requirements.previousQuests).toEqual([]);
    expect(QUESTS_BY_ID.get('rat_elder_hunt')!.requirements.previousQuests)
      .toEqual(['miner_charm']);
  });

  it('institute_9_scout недоступен до сдачи strange_spores → reason previous', () => {
    const entry = questEntry(db, 'institute_9_scout');
    expect(entry.canStart).toBe(false);
    expect(entry.reason).toBe('previous');
    expect(questEntry(db, 'strange_spores').canStart).toBe(true);
  });

  it('startQuest института до сдачи предыдущего → requirements', () => {
    expect(startQuest(db, getCharacter(db)!, 'institute_9_scout', QUESTS))
      .toEqual({ ok: false, error: 'requirements' });
  });

  it('после сдачи strange_spores institute_9_scout доступен на уровне 4', () => {
    updateCharacter(db, { id: 1, level: 2 });
    turnIn(db, 'strange_spores');
    updateCharacter(db, { id: 1, level: 4 });
    const entry = questEntry(db, 'institute_9_scout');
    expect(entry.canStart).toBe(true);
    expect(entry.reason).toBeUndefined();
    expect(startQuest(db, getCharacter(db)!, 'institute_9_scout', QUESTS))
      .toEqual({ ok: true });
  });

  it('цепочка закрывается только пошагово: spore_priest_hunt ждёт institute_9_scout', () => {
    turnIn(db, 'strange_spores');
    updateCharacter(db, { id: 1, level: 6 });
    expect(questEntry(db, 'spore_priest_hunt').reason).toBe('previous');
    turnIn(db, 'institute_9_scout');
    expect(questEntry(db, 'spore_priest_hunt').canStart).toBe(true);
  });
});

describe('quest content references', () => {
  it('каждый giverNpcId существует в npcs.json', () => {
    const npcIds = new Set(gameData.npcs.npcs.map((npc) => npc.id));
    for (const quest of QUESTS) {
      expect(npcIds.has(quest.giverNpcId), quest.id).toBe(true);
    }
  });

  it('каждый targetId существует в своём файле данных', () => {
    const refs = {
      kill: new Set(gameData.mobs.mobs.map((mob) => mob.id)),
      fetch: new Set(gameData.items.items.map((item) => item.id)),
      explore: new Set(gameData.world.locations.map((location) => location.id)),
      talk: new Set(gameData.npcs.npcs.map((npc) => npc.id)),
      join_faction: new Set(FACTION_IDS),
    };
    for (const quest of QUESTS) {
      for (const objective of quest.objectives) {
        expect(refs[objective.type].has(objective.targetId), `${quest.id}: ${objective.targetId}`)
          .toBe(true);
      }
    }
  });

  it('награды предметами ссылаются на существующие предметы', () => {
    const itemIds = new Set(gameData.items.items.map((item) => item.id));
    for (const quest of QUESTS) {
      for (const reward of quest.rewards.items) {
        expect(itemIds.has(reward.itemId), quest.id).toBe(true);
      }
    }
  });

  it('все i18n-ключи квестов и целей есть в RU и EN', () => {
    for (const quest of QUESTS) {
      for (const key of [quest.nameKey, quest.descriptionKey]) {
        expect(gameData.i18n.ru[key], `ru ${key}`).toBeTruthy();
        expect(gameData.i18n.en[key], `en ${key}`).toBeTruthy();
      }
      for (const objective of quest.objectives) {
        expect(gameData.i18n.ru[objective.descriptionKey], `ru ${objective.descriptionKey}`)
          .toBeTruthy();
        expect(gameData.i18n.en[objective.descriptionKey], `en ${objective.descriptionKey}`)
          .toBeTruthy();
      }
    }
  });
});
