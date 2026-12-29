// v0.5: faction membership, faction quest gating and the four full arsenals.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import { factionRoutes } from '../server/api/faction';
import { questRoutes } from '../server/api/quest';
import { getFactionStates } from '../server/game/entities/faction';
import {
  claimQuest,
  getAvailableQuests,
  startQuest,
} from '../server/game/entities/quest';

const ROOT = path.resolve(__dirname, '..');
const gameData = loadGameData(path.join(ROOT, 'data'));
setI18n(loadI18n(path.join(ROOT, 'data')));
let db: Database.Database;
let app: FastifyInstance;

beforeEach(async () => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Партизан',
    startLocationId: gameData.world.startLocationId,
    items: gameData.items.items,
  });
  app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData as GameData);
  await app.register(factionRoutes);
  await app.register(questRoutes);
});

afterEach(async () => {
  await app.close();
  db.close();
});


function readyToJoin(): void {
  db.prepare("UPDATE characters SET location_id = 'soviet_base' WHERE id = 1").run();
  db.prepare(
    `INSERT OR REPLACE INTO character_quests
       (character_id, quest_id, status, progress_json, turned_in_at)
     VALUES (1, 'faction_intro_soviet', 'turned_in', '{}', datetime('now'))`,
  ).run();
}

describe('v0.5 faction membership', () => {
  it('ships 44 weapons (36 firearms + 8 launchers) and an icon for each faction', () => {
    for (const faction of ['soviet', 'usa', 'europe', 'china']) {
      const weapons = gameData.items.items.filter(
        (item) => item.type === 'weapon' && item.tags.includes(`faction:${faction}`),
      );
      expect(weapons, faction).toHaveLength(44);
      expect(
        weapons.filter((weapon) => weapon.type === 'weapon' && weapon.factionRep === 0),
        faction,
      ).toHaveLength(1);
      for (const weapon of weapons) {
        expect(weapon.iconImage, weapon.id).toBe(`/assets/icons/equipment/${weapon.id}.png`);
        expect(fs.existsSync(path.join(ROOT, 'client', weapon.iconImage!.slice(1))), weapon.id)
          .toBe(true);
      }
    }
  });

  it('starts neutral, joins one faction and refuses a second one', async () => {
    const before = await app.inject({ method: 'GET', url: '/api/faction' });
    expect(before.statusCode).toBe(200);
    expect(before.json().membership).toBeNull();
    expect(before.json().reputationMax).toBe(40);

    readyToJoin();
    const join = await app.inject({
      method: 'POST',
      url: '/api/faction/join',
      payload: { factionId: 'soviet' },
    });
    expect(join.statusCode).toBe(200);
    expect(join.json().membership).toBe('soviet');
    expect(getCharacter(db)!.faction_id).toBe('soviet');

    const again = await app.inject({
      method: 'POST',
      url: '/api/faction/join',
      payload: { factionId: 'usa' },
    });
    expect(again.statusCode).toBe(400);
    expect(again.json().error).toBe('already_member');
  });

  it('hides other factions’ open quests after joining a faction', async () => {
    const quests = gameData.quests.quests;
    const before = getAvailableQuests(db, getCharacter(db)!, quests).map((entry) => entry.quest.id);
    expect(before).toContain('usa_patrol_duty');

    readyToJoin();
    await app.inject({
      method: 'POST',
      url: '/api/faction/join',
      payload: { factionId: 'soviet' },
    });
    const after = getAvailableQuests(db, getCharacter(db)!, quests).map((entry) => entry.quest.id);
    expect(after).toContain('soviet_oath');
    expect(after).toContain('faction_oath_soviet');
    expect(after).not.toContain('usa_patrol_duty');
    expect(after).not.toContain('faction_oath_usa');
    expect(after).not.toContain('faction_intro_usa');
  });

  it('completes the oath quest when the player joins the faction', async () => {
    const quests = gameData.quests.quests;
    readyToJoin();
    expect(startQuest(db, getCharacter(db)!, 'faction_oath_soviet', quests).ok).toBe(true);

    const join = await app.inject({
      method: 'POST',
      url: '/api/faction/join',
      payload: { factionId: 'soviet' },
    });
    expect(join.statusCode).toBe(200);

    const row = db.prepare(
      "SELECT status FROM character_quests WHERE quest_id = 'faction_oath_soviet'",
    ).get() as { status: string };
    expect(row.status).toBe('completed');
  });

  it('pre-completes the oath if the player joined before taking it', async () => {
    const quests = gameData.quests.quests;
    readyToJoin();
    await app.inject({
      method: 'POST',
      url: '/api/faction/join',
      payload: { factionId: 'soviet' },
    });
    expect(startQuest(db, getCharacter(db)!, 'faction_oath_soviet', quests).ok).toBe(true);
    const row = db.prepare(
      "SELECT status FROM character_quests WHERE quest_id = 'faction_oath_soviet'",
    ).get() as { status: string };
    expect(row.status).toBe('completed');
  });

  it('v1.96: taking one faction chain locks the others and marks the candidate', () => {
    const quests = gameData.quests.quests;
    const character = getCharacter(db)!;

    // Neutral: all four intro chains are visible.
    const before = getAvailableQuests(db, character, quests).map((entry) => entry.quest.id);
    for (const id of ['faction_intro_soviet', 'faction_intro_usa', 'faction_intro_europe', 'faction_intro_china']) {
      expect(before).toContain(id);
    }

    // Taking the soviet chain hides the other three and blocks their start.
    expect(startQuest(db, character, 'faction_intro_soviet', quests).ok).toBe(true);
    const after = getAvailableQuests(db, character, quests).map((entry) => entry.quest.id);
    expect(after).toContain('faction_intro_soviet');
    expect(after).not.toContain('faction_intro_usa');
    expect(after).not.toContain('faction_intro_europe');
    expect(after).not.toContain('faction_intro_china');
    expect(startQuest(db, character, 'faction_intro_usa', quests)).toEqual({
      ok: false,
      error: 'other_chain',
    });

    // The faction menu shows "wants to join" for soviet only.
    const states = getFactionStates(db);
    expect(states.find((entry) => entry.id === 'soviet')?.candidate).toBe(true);
    expect(states.find((entry) => entry.id === 'usa')?.candidate).toBe(false);
  });

  it('v1.96: leaving the faction re-opens every enlistment chain', async () => {
    const quests = gameData.quests.quests;
    readyToJoin();
    await app.inject({
      method: 'POST',
      url: '/api/faction/join',
      payload: { factionId: 'soviet' },
    });
    expect(getAvailableQuests(db, getCharacter(db)!, quests).map((entry) => entry.quest.id))
      .not.toContain('faction_intro_usa');
    await app.inject({ method: 'POST', url: '/api/faction/leave' });
    const reopened = getAvailableQuests(db, getCharacter(db)!, quests).map((entry) => entry.quest.id);
    expect(reopened).toContain('faction_intro_usa');
    expect(reopened).toContain('faction_intro_europe');
    expect(startQuest(db, getCharacter(db)!, 'faction_intro_usa', quests).ok).toBe(true);
    expect(getFactionStates(db).find((entry) => entry.id === 'soviet')?.candidate).toBe(false);
  });

  it('gates faction quests by membership and leaves back to neutral', async () => {
    const quests = gameData.quests.quests;
    const character = getCharacter(db)!;
    const locked = getAvailableQuests(db, character, quests)
      .find((entry) => entry.quest.id === 'soviet_oath')!;
    expect(locked.canStart).toBe(false);
    expect(locked.reason).toBe('faction');

    readyToJoin();
    await app.inject({
      method: 'POST',
      url: '/api/faction/join',
      payload: { factionId: 'soviet' },
    });
    const unlocked = getAvailableQuests(db, getCharacter(db)!, quests)
      .find((entry) => entry.quest.id === 'soviet_oath')!;
    expect(unlocked.canStart).toBe(true);

    const leave = await app.inject({ method: 'POST', url: '/api/faction/leave' });
    expect(leave.statusCode).toBe(200);
    expect(leave.json().membership).toBeNull();
    expect(getCharacter(db)!.faction_id).toBeNull();
  });

  it('refuses to start or claim a faction quest outside its faction', async () => {
    const quests = gameData.quests.quests;
    expect(startQuest(db, getCharacter(db)!, 'soviet_oath', quests)).toEqual({
      ok: false,
      error: 'faction',
    });

    readyToJoin();
    await app.inject({
      method: 'POST',
      url: '/api/faction/join',
      payload: { factionId: 'soviet' },
    });
    expect(startQuest(db, getCharacter(db)!, 'soviet_oath', quests).ok).toBe(true);
    db.prepare(
      "UPDATE character_quests SET status = 'completed' WHERE quest_id = 'soviet_oath'",
    ).run();

    await app.inject({ method: 'POST', url: '/api/faction/leave' });
    expect(claimQuest(db, getCharacter(db)!, 'soviet_oath', quests)).toEqual({
      ok: false,
      error: 'faction',
    });
  });
});
