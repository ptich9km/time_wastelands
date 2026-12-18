// v0.61: interlude cards. The world pushes a situation into the session, the
// player picks an answer, the server applies the consequences.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter, getCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { addItem, getInventory } from '../server/db/inventory-repo';
import { loadGameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';
import {
  applyInterludeChoice,
  buildInterludeContext,
  conditionsMatch,
  declineInterlude,
  maybeOfferInterlude,
  requirementStatus,
} from '../server/game/world/interludes';
import { addHeat } from '../server/game/entities/faction-front';
import { addReputation, setReputation } from '../server/db/faction-repo';
import {
  createInterlude,
  getInterlude,
} from '../server/db/interlude-repo';
import { saveLocationStrategy, getLocationStrategy } from '../server/db/strategy-repo';
import { startBattle } from '../server/game/battle/service';
import { installCharacterContext } from '../server/api/auth';
import { interludeRoutes } from '../server/api/interludes';
import { getCharacterQuests } from '../server/game/entities/quest';

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const CLIENT_ASSETS = path.resolve(__dirname, '..', 'client', 'assets');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

const templates = gameData.interludes!.interludes;
const robbers = templates.find((entry) => entry.id === 'robbers')!;
const patrol = templates.find((entry) => entry.id === 'patrol')!;
const stalker = templates.find((entry) => entry.id === 'wounded_stalker')!;

let db: Database.Database;
let app: FastifyInstance;

beforeEach(async () => {
  db = openDb(':memory:');
  app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData as typeof gameData);
  installCharacterContext(app);
  await app.register(interludeRoutes);
});

afterEach(async () => {
  await app.close();
  db.close();
});

function makeCharacter(locationId = 'ash_fields') {
  return createCharacter(db, {
    name: 'Свидетель',
    startLocationId: locationId,
    items: gameData.items.items,
    newGame: true,
  });
}

function offer(templateId: string, payload: Record<string, unknown> = {}) {
  return createInterlude(db, {
    characterId: getCharacter(db)!.id,
    templateId,
    payload,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
  });
}

describe('v0.61 interlude selection', () => {
  it('requires carried loot and a dangerous, non-safe location', () => {
    makeCharacter('ash_fields');
    let context = buildInterludeContext({ db, gameData, character: getCharacter(db)! });
    expect(context.safeZone).toBe(false);
    expect(context.carriedValue).toBe(0);
    expect(conditionsMatch(robbers.conditions, context)).toBe(false);

    addItem(db, 'scrap_metal', 60);
    context = buildInterludeContext({ db, gameData, character: getCharacter(db)! });
    expect(context.carriedValue).toBeGreaterThanOrEqual(400);
    expect(conditionsMatch(robbers.conditions, context)).toBe(true);

    // Zarya is central: the robbers never appear in a safe zone.
    updateCharacter(db, { id: getCharacter(db)!.id, location_id: 'zarya' });
    const safe = buildInterludeContext({ db, gameData, character: getCharacter(db)! });
    expect(safe.safeZone).toBe(true);
    expect(conditionsMatch(robbers.conditions, safe)).toBe(false);
  });

  it('gates the patrol on foreign control and heat', () => {
    makeCharacter('old_crossing');
    let context = buildInterludeContext({ db, gameData, character: getCharacter(db)! });
    expect(context.controllerId).toBe('soviet');
    expect(context.ownTerritorialFactionId).toBeNull();
    expect(conditionsMatch(patrol.conditions, context)).toBe(false);

    addHeat(db, 'soviet', 1);
    context = buildInterludeContext({ db, gameData, character: getCharacter(db)! });
    expect(context.heat).toBe(1);
    expect(conditionsMatch(patrol.conditions, context)).toBe(true);
  });

  it('reports one reason per unmet requirement with the expected priority', () => {
    makeCharacter('ash_fields');
    saveLocationStrategy(db, {
      locationId: 'ash_fields',
      controllerId: 'soviet',
      garrison: 5,
      unrest: 0,
      resourceKind: null,
      updatedAt: new Date().toISOString(),
    });
    const character = getCharacter(db)!;
    const context = buildInterludeContext({ db, gameData, character });
    const nameFaction = robbers.choices.find((entry) => entry.id === 'name_faction')!;
    expect(requirementStatus(nameFaction.requires, context, character, db)).toBe(
      'reputation',
    );
    setReputation(db, 'soviet', 25);
    const withRep = buildInterludeContext({ db, gameData, character });
    expect(requirementStatus(nameFaction.requires, withRep, character, db)).toBeNull();

    const help = stalker.choices.find((entry) => entry.id === 'help')!;
    expect(requirementStatus(help.requires, context, character, db)).toBe('item');
    addItem(db, 'medkit', 1);
    expect(requirementStatus(help.requires, context, character, db)).toBeNull();

    const buy = templates
      .find((entry) => entry.id === 'smuggler')!
      .choices.find((entry) => entry.id === 'buy')!;
    expect(requirementStatus(buy.requires, context, character, db)).toBe('money');
  });

  it('creates one open offer and respects the global gap', () => {
    makeCharacter('old_crossing');
    addHeat(db, 'soviet', 2);
    const character = getCharacter(db)!;
    const first = maybeOfferInterlude({
      db,
      gameData,
      character,
      minGapMs: 0,
      rng: () => 0,
    });
    expect(first).not.toBeNull();
    expect(first!.templateId).toBe('patrol');

    const second = maybeOfferInterlude({
      db,
      gameData,
      character,
      minGapMs: 0,
      rng: () => 0,
    });
    expect(second!.id).toBe(first!.id);

    declineInterlude({ db, event: first! });
    const blocked = maybeOfferInterlude({
      db,
      gameData,
      character,
      minGapMs: 30 * 60 * 1000,
      rng: () => 0,
    });
    expect(blocked).toBeNull();
  });

  it('gives a fresh character a 30-minute quiet period before the first random event', () => {
    makeCharacter('old_crossing');
    addHeat(db, 'soviet', 2);
    const character = getCharacter(db)!;
    const now = Date.now();
    const early = maybeOfferInterlude({
      db,
      gameData,
      character,
      now,
      rng: () => 0,
    });
    expect(early).toBeNull();
    const later = maybeOfferInterlude({
      db,
      gameData,
      character,
      now: now + 30 * 60 * 1000 + 1000,
      rng: () => 0,
    });
    expect(later).not.toBeNull();
  });

  it('never offers a card during an active battle', () => {
    const character = makeCharacter('ash_fields');
    addItem(db, 'scrap_metal', 60);
    const started = startBattle({
      db,
      gameData,
      character,
      mobIds: ['bandit_scout'],
      lang: 'ru',
    });
    expect(started.ok).toBe(true);
    const offered = maybeOfferInterlude({
      db,
      gameData,
      character: getCharacter(db)!,
      minGapMs: 0,
    });
    expect(offered).toBeNull();
  });
});

describe('v0.61 interlude resolution', () => {
  it('opens the promised radio follow-up quest instead of a dead end', () => {
    makeCharacter('pepel');
    const event = offer('radio_voice');
    const outcome = applyInterludeChoice({
      db,
      gameData,
      character: getCharacter(db)!,
      event,
      choiceId: 'accept',
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.resolution.report.questStarted).toBe(true);
    const quests = getCharacterQuests(db);
    expect(quests.some((quest) => quest.questId === 'radio_deal')).toBe(true);
  });

  it('takes 30% of every resource stack when the player pays off the robbers', () => {
    makeCharacter('ash_fields');
    addItem(db, 'scrap_metal', 10);
    addItem(db, 'wood', 10);
    const event = offer('robbers');
    const outcome = applyInterludeChoice({
      db,
      gameData,
      character: getCharacter(db)!,
      event,
      choiceId: 'pay',
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.resolution.report.resourcesLost).toBe(6);
    const counts = new Map(getInventory(db).map((row) => [row.itemId, row.qty]));
    expect(counts.get('scrap_metal')).toBe(7);
    expect(counts.get('wood')).toBe(7);
    expect(getInterlude(db, event.id)?.status).toBe('accepted');
  });

  it('returns a battle spec for a refusal instead of starting a battle itself', () => {
    makeCharacter('ash_fields');
    const event = offer('robbers');
    const outcome = applyInterludeChoice({
      db,
      gameData,
      character: getCharacter(db)!,
      event,
      choiceId: 'refuse',
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.resolution.battle?.mobIds).toHaveLength(3);
    expect(outcome.resolution.battle?.mobIds[0]).toBe('bandit_scout');
    // The engine layer does not create the fight; the REST route does.
    expect(db.prepare('SELECT COUNT(*) AS n FROM battle_sessions').get()).toEqual({ n: 0 });
  });

  it('turns a patrol refusal into rep loss, heat and a code-level patrol fight', () => {
    makeCharacter('old_crossing');
    addHeat(db, 'soviet', 1);
    addReputation(db, 'soviet', 10);
    const event = offer('patrol', { controllerId: 'soviet' });
    const outcome = applyInterludeChoice({
      db,
      gameData,
      character: getCharacter(db)!,
      event,
      choiceId: 'resist',
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.resolution.battle?.mobIds[0]).toBe('soviet_patrol');
    expect(outcome.resolution.report.reputation).toEqual([
      { factionId: 'soviet', amount: -10 },
    ]);
  });

  it('spends the medkit and drops a cache for the wounded stalker', () => {
    makeCharacter('pine_forest');
    addItem(db, 'medkit', 1);
    const beforeMoney = getCharacter(db)!.money;
    const event = offer('wounded_stalker');
    const outcome = applyInterludeChoice({
      db,
      gameData,
      character: getCharacter(db)!,
      event,
      choiceId: 'help',
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.resolution.report.poiGranted).toBe(true);
    expect(getCharacter(db)!.money).toBe(beforeMoney + 60);
    expect(getInventory(db).some((row) => row.itemId === 'medkit')).toBe(false);
    const poi = db
      .prepare(
        "SELECT COUNT(*) AS n FROM location_pois WHERE character_id = ? AND location_id = 'pine_forest' AND kind = 'cache'",
      )
      .get(getCharacter(db)!.id) as { n: number };
    expect(poi.n).toBe(1);
  });

  it('gives up a captured location on an abandoned mutiny', () => {
    makeCharacter('old_crossing');
    const character = getCharacter(db)!;
    updateCharacter(db, { id: character.id, faction_id: 'soviet' });
    saveLocationStrategy(db, {
      locationId: 'ash_fields',
      controllerId: 'soviet',
      garrison: 30,
      unrest: 70,
      resourceKind: null,
      updatedAt: new Date().toISOString(),
    });
    const event = offer('mutiny', { ownedLocationId: 'ash_fields' });
    const outcome = applyInterludeChoice({
      db,
      gameData,
      character: getCharacter(db)!,
      event,
      choiceId: 'abandon',
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.resolution.report.locationLost).toBe(true);
    expect(getLocationStrategy(db, 'ash_fields')?.controllerId).toBeNull();
  });

  it('refuses an answer that no longer meets its requirement', () => {
    makeCharacter('ash_fields');
    saveLocationStrategy(db, {
      locationId: 'ash_fields',
      controllerId: 'soviet',
      garrison: 5,
      unrest: 0,
      resourceKind: null,
      updatedAt: new Date().toISOString(),
    });
    addItem(db, 'scrap_metal', 60);
    setReputation(db, 'soviet', 25);
    const event = offer('robbers', { controllerId: 'soviet' });
    // The reputation is spent before the answer lands.
    addReputation(db, 'soviet', -25);
    const outcome = applyInterludeChoice({
      db,
      gameData,
      character: getCharacter(db)!,
      event,
      choiceId: 'name_faction',
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toBe('requirements');
    expect(getInterlude(db, event.id)?.status).toBe('offered');
  });

  it('declines without applying anything', () => {
    makeCharacter('ash_fields');
    addItem(db, 'scrap_metal', 10);
    const event = offer('robbers');
    declineInterlude({ db, event });
    expect(getInterlude(db, event.id)?.status).toBe('declined');
    expect(getInventory(db).find((row) => row.itemId === 'scrap_metal')?.qty).toBe(10);
  });
});

describe('v0.61 interlude REST', () => {
  it('answers a card once and rejects the second attempt', async () => {
    makeCharacter('ash_fields');
    addItem(db, 'scrap_metal', 10);
    const event = offer('robbers');
    const first = await app.inject({
      method: 'POST',
      url: `/api/interludes/${event.id}/choose`,
      payload: { choiceId: 'pay', lang: 'en' },
    });
    expect(first.statusCode).toBe(200);
    const body = first.json();
    expect(body.ok).toBe(true);
    expect(body.resultKey).toBe('interlude.robbers.pay.result');

    const second = await app.inject({
      method: 'POST',
      url: `/api/interludes/${event.id}/choose`,
      payload: { choiceId: 'pay' },
    });
    expect(second.statusCode).toBe(400);
    expect(second.json().error).toBe('not_offered');
  });

  it('starts the fight when the answer asks for one', async () => {
    makeCharacter('ash_fields');
    const event = offer('robbers');
    const res = await app.inject({
      method: 'POST',
      url: `/api/interludes/${event.id}/choose`,
      payload: { choiceId: 'refuse', lang: 'ru' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.battleId).toBeTruthy();
    const battle = db
      .prepare('SELECT id FROM battle_sessions WHERE id = ?')
      .get(body.battleId);
    expect(battle).toBeTruthy();
  });

  it('declines through the REST route', async () => {
    makeCharacter('ash_fields');
    const event = offer('robbers');
    const res = await app.inject({
      method: 'POST',
      url: `/api/interludes/${event.id}/decline`,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().ok).toBe(true);
    expect(getInterlude(db, event.id)?.status).toBe('declined');
  });
});

describe('v0.61 patrol battles', () => {
  it('resolves a code-level patrol id in startBattle', () => {
    const character = makeCharacter('old_crossing');
    const started = startBattle({
      db,
      gameData,
      character,
      mobIds: ['soviet_patrol'],
      lang: 'ru',
      skipLevelCheck: true,
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const mob = started.state.participants.find(
      (participant) => participant.refId === 'soviet_patrol',
    );
    expect(mob).toBeTruthy();
    // Base patrol level is 4; the fallback never downgrades it.
    expect(mob!.mobLevel).toBe(Math.max(4, Math.min(22, character.level + 1)));
  });
});

describe('v0.61 interlude data', () => {
  it('has every card text in both dictionaries', () => {
    for (const template of templates) {
      for (const lang of ['ru', 'en'] as const) {
        const dict = gameData.i18n[lang];
        expect(dict[template.titleKey]).toBeTruthy();
        expect(dict[template.bodyKey]).toBeTruthy();
        for (const choice of template.choices) {
          expect(dict[choice.labelKey]).toBeTruthy();
          expect(dict[choice.hintKey]).toBeTruthy();
          expect(dict[`interlude.${template.id}.${choice.id}.result`]).toBeTruthy();
        }
      }
    }
  });

  it('ships a 512x512 illustration for every artId', () => {
    const dir = path.join(CLIENT_ASSETS, 'interludes');
    const runtime = new Set(
      fs.readdirSync(dir).filter((name) => name.endsWith('.png')).map((name) => name.slice(0, -4)),
    );
    for (const template of templates) {
      const file = path.join(dir, `${template.artId}.png`);
      expect(fs.existsSync(file), `missing card art for ${template.id}`).toBe(true);
      const head = Buffer.alloc(24);
      const fd = fs.openSync(file, 'r');
      try {
        fs.readSync(fd, head, 0, 24, 0);
      } finally {
        fs.closeSync(fd);
      }
      expect(head.subarray(1, 4).toString('ascii'), template.artId).toBe('PNG');
      expect(head.readUInt32BE(16), `${template.artId} width`).toBe(512);
      expect(head.readUInt32BE(20), `${template.artId} height`).toBe(512);
      runtime.delete(template.artId);
    }
    expect([...runtime], 'orphan card art without an artId').toEqual([]);
  });
});
