// v0.2-C1a: quest framework — data/schema, DB state, start/progress/claim,
// REST API and the kill/fetch/explore/talk hooks.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { getCharacter, updateCharacter } from '../server/db/character-repo';
import { FACTION_IDS } from '../server/data/factions';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { buildBattleState } from '../server/game/battle/start';
import { syncAfterBattle } from '../server/game/battle/sync';
import {
  claimQuest,
  getAvailableQuests,
  getCharacterQuests,
  getQuestProgress,
  onExplore,
  onItemAdded,
  onKill,
  onTalk,
  startQuest,
  updateProgress,
} from '../server/game/entities/quest';
import { questRoutes } from '../server/api/quest';
import { worldRoutes } from '../server/api/world';
import { npcRoutes } from '../server/api/npc';
import { loadGameData, crossValidate, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import {
  createQuestsFileSchema,
  QuestsFileSchema,
  type Quest,
  type QuestsFile,
} from '../server/schemas/quests';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));
const QUESTS = gameData.quests.quests;

// The shipped data has no talk quest; the hook is exercised with this one.
const talkQuest: Quest = {
  id: 'word_to_koval',
  nameKey: 'quest.rat_plague.name',
  descriptionKey: 'quest.rat_plague.desc',
  giverNpcId: 'vera',
  unlocksPsi: false,
  requirements: { level: 1, previousQuests: [] },
  startRecipes: [],
  objectives: [
    {
      type: 'talk',
      targetId: 'koval',
      count: 1,
      descriptionKey: 'quest.rat_plague.obj',
    },
  ],
  rewards: { xp: 0, money: 0, reputation: 0, items: [], recipes: [] },
};
const TALK_QUESTS = [...QUESTS, talkQuest];
const TALK_DATA = {
  ...gameData,
  quests: { version: '1.0', quests: TALK_QUESTS },
} as GameData;

function refs() {
  return {
    mobIds: new Set(gameData.mobs.mobs.map((mob) => mob.id)),
    itemIds: new Set(gameData.items.items.map((item) => item.id)),
    locationIds: new Set(gameData.world.locations.map((location) => location.id)),
    npcIds: new Set(gameData.npcs.npcs.map((npc) => npc.id)),
    factionIds: new Set(FACTION_IDS),
  };
}

function makeDb(): Database.Database {
  const db = openDb(':memory:');
  createCharacter(db, {
    name: 'Странник',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  return db;
}

function markAllMobsDead(db: Database.Database, mobCount = 5) {
  const player = getCharacter(db)!;
  const mob = gameData.mobs.mobs.find((m) => m.id === 'pipe_rat')!;
  const state = buildBattleState(
    db,
    gameData.world,
    player,
    Array.from({ length: mobCount }, () => mob),
    'ru',
    gameData.items.items,
    [],
    gameData.battleConfig,
  );
  for (const participant of state.participants) {
    if (participant.kind === 'mob') participant.hp = 0;
  }
  return { ...state, status: 'victory' as const, phase: 'finished' as const };
}

describe('data/quests.json + QuestsFileSchema', () => {
  it('загружает квесты, i18n-ключи есть в обоих языках', () => {
    expect(QUESTS.length).toBeGreaterThanOrEqual(12);
    for (const quest of QUESTS) {
      expect(gameData.i18n.ru[quest.nameKey]).toBeTruthy();
      expect(gameData.i18n.en[quest.nameKey]).toBeTruthy();
      expect(gameData.i18n.ru[quest.descriptionKey]).toBeTruthy();
      expect(gameData.i18n.en[quest.descriptionKey]).toBeTruthy();
      for (const objective of quest.objectives) {
        expect(gameData.i18n.ru[objective.descriptionKey]).toBeTruthy();
        expect(gameData.i18n.en[objective.descriptionKey]).toBeTruthy();
      }
    }
  });

  it('несуществующий targetId → ошибка схемы с refs', () => {
    const bad = {
      version: '1.0',
      quests: [
        {
          ...QUESTS[0],
          id: 'bad_target',
          objectives: [
            { type: 'kill', targetId: 'ghost_mob', count: 1, descriptionKey: 'quest.rat_plague.obj' },
          ],
        },
      ],
    };
    expect(() => createQuestsFileSchema(refs()).parse(bad)).toThrow();
  });

  it('дубликат quest.id → ошибка', () => {
    const bad = { version: '1.0', quests: [QUESTS[0], QUESTS[0]] };
    expect(() => QuestsFileSchema.parse(bad)).toThrow();
  });

  it('crossValidate: неизвестный giverNpcId → ошибка', () => {
    const badQuests: QuestsFile = {
      version: '1.0',
      quests: [{ ...QUESTS[0], giverNpcId: 'ghost_npc' }],
    };
    expect(() => crossValidate({ ...gameData, quests: badQuests })).toThrow();
  });
});

describe('quests: startQuest / getAvailableQuests', () => {
  let db: Database.Database;
  beforeEach(() => { db = makeDb(); });
  afterEach(() => db.close());

  it('валидный старт → active', () => {
    const character = getCharacter(db)!;
    expect(startQuest(db, character, 'rat_plague', QUESTS)).toEqual({ ok: true });
    expect(getCharacterQuests(db)).toEqual([
      expect.objectContaining({ questId: 'rat_plague', status: 'active', progress: {} }),
    ]);
  });

  it('повторный старт → already_taken', () => {
    const character = getCharacter(db)!;
    startQuest(db, character, 'rat_plague', QUESTS);
    expect(startQuest(db, character, 'rat_plague', QUESTS))
      .toEqual({ ok: false, error: 'already_taken' });
  });

  it('level < requirements → requirements, в списке reason level', () => {
    const character = getCharacter(db)!;
    expect(startQuest(db, character, 'mine_scout', QUESTS))
      .toEqual({ ok: false, error: 'requirements' });
    const entry = getAvailableQuests(db, character, QUESTS)
      .find((quest) => quest.quest.id === 'mine_scout')!;
    expect(entry.canStart).toBe(false);
    expect(entry.reason).toBe('level');
  });

  it('несуществующий квест → not_found', () => {
    expect(startQuest(db, getCharacter(db)!, 'ghost_quest', QUESTS))
      .toEqual({ ok: false, error: 'not_found' });
  });
});

describe('quests: updateProgress / hooks', () => {
  let db: Database.Database;
  beforeEach(() => { db = makeDb(); });
  afterEach(() => db.close());

  it('kill: 5 pipe_rat → completed', () => {
    const character = getCharacter(db)!;
    startQuest(db, character, 'rat_plague', QUESTS);
    onKill(db, 'pipe_rat', 5, QUESTS);
    expect(getQuestProgress(db, 'rat_plague')).toEqual({ 0: 5 });
    expect(getCharacterQuests(db)[0].status).toBe('completed');
  });

  it('fetch: 3 medkit через addItem → completed', () => {
    db.prepare("DELETE FROM inventory WHERE item_id = 'medkit'").run();
    startQuest(db, getCharacter(db)!, 'medkit_for_vera', QUESTS);
    addItem(db, 'medkit', 3, null, QUESTS);
    expect(getQuestProgress(db, 'medkit_for_vera')).toEqual({ 0: 3 });
    expect(getCharacterQuests(db)[0].status).toBe('completed');
  });

  it('fetch: items owned before start count toward the objective', () => {
    db.prepare("DELETE FROM inventory WHERE item_id = 'medkit'").run();
    addItem(db, 'medkit', 3);
    startQuest(db, getCharacter(db)!, 'medkit_for_vera', QUESTS);
    expect(getQuestProgress(db, 'medkit_for_vera')).toEqual({ 0: 3 });
    expect(getCharacterQuests(db)[0].status).toBe('completed');
  });

  it('explore: 1 mine_entrance → completed', () => {
    updateCharacter(db, { id: 1, level: 2 });
    startQuest(db, getCharacter(db)!, 'mine_scout', QUESTS);
    onExplore(db, 'mine_entrance', QUESTS);
    expect(getQuestProgress(db, 'mine_scout')).toEqual({ 0: 1 });
    expect(getCharacterQuests(db)[0].status).toBe('completed');
  });

  it('talk: 1 koval → completed', () => {
    startQuest(db, getCharacter(db)!, talkQuest.id, TALK_QUESTS);
    onTalk(db, 'koval', TALK_QUESTS);
    expect(getQuestProgress(db, talkQuest.id)).toEqual({ 0: 1 });
    expect(getCharacterQuests(db)[0].status).toBe('completed');
  });

  it('updateProgress мимо цели не меняет квест', () => {
    const character = getCharacter(db)!;
    startQuest(db, character, 'rat_plague', QUESTS);
    updateProgress(db, character, QUESTS.find((q) => q.id === 'rat_plague')!, 0, 0);
    expect(getCharacterQuests(db)[0].progress).toEqual({ 0: 0 });
    expect(getCharacterQuests(db)[0].status).toBe('active');
  });

  it('fetch hook: addItem medkit ×3 → пересчёт по рюкзаку', () => {
    db.prepare("DELETE FROM inventory WHERE item_id = 'medkit'").run();
    startQuest(db, getCharacter(db)!, 'medkit_for_vera', QUESTS);
    // v0.40: the hook no longer adds a delta, it recounts the holdings.
    onItemAdded(db, 'medkit', 3, QUESTS);
    expect(getQuestProgress(db, 'medkit_for_vera')[0] ?? 0).toBe(0);
    addItem(db, 'medkit', 3);
    onItemAdded(db, 'medkit', 3, QUESTS);
    expect(getQuestProgress(db, 'medkit_for_vera')[0]).toBe(3);
  });
});

describe('quests: claimQuest', () => {
  let db: Database.Database;
  beforeEach(() => { db = makeDb(); });
  afterEach(() => db.close());

  function completeRatQuest() {
    startQuest(db, getCharacter(db)!, 'rat_plague', QUESTS);
    onKill(db, 'pipe_rat', 5, QUESTS);
  }

  it('completed → xp, money, items начислены, status turned_in', () => {
    completeRatQuest();
    const before = getCharacter(db)!;
    const medkitsBefore = getInventory(db)
      .filter((row) => row.itemId === 'medkit')
      .reduce((sum, row) => sum + row.qty, 0);

    const result = claimQuest(db, before, 'rat_plague', QUESTS);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rewards.xp).toBe(50);
      expect(result.rewards.money).toBe(20);
      expect(result.rewards.items).toEqual([{ itemId: 'medkit', qty: 1 }]);
    }

    const after = getCharacter(db)!;
    expect(after.xp).toBe(before.xp + 50);
    expect(after.money).toBe(before.money + 20);
    const medkitsAfter = getInventory(db)
      .filter((row) => row.itemId === 'medkit')
      .reduce((sum, row) => sum + row.qty, 0);
    expect(medkitsAfter).toBe(medkitsBefore + 1);
    expect(getCharacterQuests(db)[0].status).toBe('turned_in');
    expect(getCharacterQuests(db)[0].turnedInAt).toBeTruthy();
  });

  it('not completed → not_completed', () => {
    startQuest(db, getCharacter(db)!, 'rat_plague', QUESTS);
    expect(claimQuest(db, getCharacter(db)!, 'rat_plague', QUESTS))
      .toEqual({ ok: false, error: 'not_completed' });
  });

  it('несуществующий квест → not_found', () => {
    expect(claimQuest(db, getCharacter(db)!, 'ghost_quest', QUESTS))
      .toEqual({ ok: false, error: 'not_found' });
  });

  it('levelup при начислении XP: 590 + 30 → level 2', () => {
    updateCharacter(db, { id: 1, xp: 590 });
    startQuest(db, getCharacter(db)!, 'medkit_for_vera', QUESTS);
    // v0.40: the fetch objective reads the backpack, so the goods must exist.
    addItem(db, 'medkit', 3);
    onItemAdded(db, 'medkit', 3, QUESTS);

    const result = claimQuest(db, getCharacter(db)!, 'medkit_for_vera', QUESTS, {
      levelTable: gameData.levelTable,
      xpConfig: gameData.battleConfig.xp,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rewards.levelUp).toBe(true);
      expect(result.rewards.newLevel).toBe(2);
    }
    const after = getCharacter(db)!;
    expect(after.level).toBe(2);
    expect(after.xp).toBe(20);
  });
});

describe('quests: battle kill hook integration', () => {
  let db: Database.Database;
  beforeEach(() => { db = makeDb(); });
  afterEach(() => db.close());

  it('победа над 5 pipe_rat через syncAfterBattle → прогресс +5, completed', () => {
    startQuest(db, getCharacter(db)!, 'rat_plague', QUESTS);
    const victory = markAllMobsDead(db, 5);

    syncAfterBattle({
      db,
      state: victory,
      items: gameData.items.items,
      mobs: gameData.mobs.mobs,
      config: gameData.battleConfig,
      levelTable: gameData.levelTable,
      world: gameData.world,
      lang: 'ru',
      rng: () => 0.5,
      quests: QUESTS,
    });

    expect(getQuestProgress(db, 'rat_plague')).toEqual({ 0: 5 });
    expect(getCharacterQuests(db)[0].status).toBe('completed');
  });
});

describe('quests: travel explore hook and NPC talk hook', () => {
  let db: Database.Database;
  let app: FastifyInstance;

  beforeEach(() => { db = makeDb(); });
  afterEach(async () => {
    await app?.close();
    db.close();
    vi.restoreAllMocks();
  });

  it('travel в mine_entrance → прогресс +1', async () => {
    updateCharacter(db, { id: 1, level: 2, location_id: 'ash_fields' });
    startQuest(db, getCharacter(db)!, 'mine_scout', QUESTS);
    vi.spyOn(Math, 'random').mockReturnValue(0.999);

    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(worldRoutes);

    const res = await app.inject({
      method: 'POST',
      url: '/api/travel',
      payload: { to: 'mine_entrance' },
    });
    expect(res.statusCode).toBe(200);
    expect(getQuestProgress(db, 'mine_scout')).toEqual({ 0: 1 });
    expect(getCharacterQuests(db)[0].status).toBe('completed');
  });

  it('getNpcDialog через GET /api/npc/koval → прогресс +1', async () => {
    startQuest(db, getCharacter(db)!, talkQuest.id, TALK_QUESTS);

    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', TALK_DATA);
    await app.register(npcRoutes);

    const res = await app.inject({ method: 'GET', url: '/api/npc/koval?lang=ru' });
    expect(res.statusCode).toBe(200);
    expect(getQuestProgress(db, talkQuest.id)).toEqual({ 0: 1 });
    expect(getCharacterQuests(db)[0].status).toBe('completed');
  });
});

describe('quests REST API', () => {
  let app: FastifyInstance;
  let db: Database.Database;

  beforeEach(async () => {
    db = makeDb();
    app = Fastify();
    app.decorate('db', db);
    app.decorate('gameData', gameData);
    await app.register(questRoutes);
  });

  afterEach(async () => {
    await app.close();
    db.close();
  });

  it('GET /api/quests → все квесты, rat_plague доступен', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/quests' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    // v1.49: interlude-only radio_deal is hidden until an interlude starts it.
    expect(body.available).toHaveLength(
      QUESTS.filter((quest) => !quest.interludeOnly).length,
    );
    const rat = body.available.find((quest: { questId: string }) => quest.questId === 'rat_plague');
    expect(rat.canStart).toBe(true);
    expect(body.active).toEqual([]);
    expect(body.completed).toEqual([]);
  });

  it('POST start → 200 active; claim до выполнения → 400 not_completed', async () => {
    const start = await app.inject({
      method: 'POST',
      url: '/api/quests/start',
      payload: { questId: 'rat_plague' },
    });
    expect(start.statusCode).toBe(200);
    const active = start.json().quests.find(
      (quest: { questId: string }) => quest.questId === 'rat_plague',
    );
    expect(active.status).toBe('active');

    const claim = await app.inject({
      method: 'POST',
      url: '/api/quests/claim',
      payload: { questId: 'rat_plague' },
    });
    expect(claim.statusCode).toBe(400);
    expect(claim.json().error).toBe('not_completed');
  });

  it('POST start повторно → 400 already_taken', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/quests/start',
      payload: { questId: 'rat_plague' },
    });
    const second = await app.inject({
      method: 'POST',
      url: '/api/quests/start',
      payload: { questId: 'rat_plague' },
    });
    expect(second.statusCode).toBe(400);
    expect(second.json().error).toBe('already_taken');
  });

  it('POST claim completed → 200, xp +50, money +20, medkit +1', async () => {
    startQuest(db, getCharacter(db)!, 'rat_plague', QUESTS);
    onKill(db, 'pipe_rat', 5, QUESTS);
    const before = getCharacter(db)!;

    const res = await app.inject({
      method: 'POST',
      url: '/api/quests/claim',
      payload: { questId: 'rat_plague' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.character.xp).toBe(before.xp + 50);
    expect(body.character.money).toBe(before.money + 20);
    expect(body.rewards.xp).toBe(50);
    expect(body.rewards.money).toBe(20);
    expect(body.rewards.items).toEqual([{ itemId: 'medkit', qty: 1 }]);
  });
});
