// v0.94: helper-guide art set and reward/objective icon enrichment used by
// the compact quest log and contract board.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { openDb } from '../server/db';
import { createCharacter } from '../server/game/entities/character';
import { updateCharacter } from '../server/db/character-repo';
import { setReputation } from '../server/db/faction-repo';
import { questRoutes } from '../server/api/quest';
import { contractRoutes } from '../server/api/contracts';
import { loadGameData, type GameData } from '../server/schemas/loader';
import { loadI18n, setI18n } from '../server/i18n';

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const gameData = loadGameData(DATA_DIR);
setI18n(loadI18n(DATA_DIR));

function pngHeader(file: string) {
  const png = fs.readFileSync(file);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  return {
    width: png.readUInt32BE(16),
    height: png.readUInt32BE(20),
    colorType: png[25],
  };
}

type QuestRewardItem = {
  itemId: string;
  qty: number;
  nameKey?: string;
  iconImage?: string;
};

type QuestLike = {
  questId: string;
  rewards: { items: QuestRewardItem[] };
  objectives: Array<{ targetId: string; targetIconImage?: string }>;
};

type ContractLike = {
  contractId: string;
  kind?: string;
  targetNameKey?: string;
  repairTargetId?: string;
  rewards: { items: QuestRewardItem[] };
};

let db: Database.Database;
let app: FastifyInstance;

beforeEach(async () => {
  db = openDb(':memory:');
  createCharacter(db, {
    name: 'Проводник',
    startLocationId: 'zarya',
    items: gameData.items.items,
    newGame: true,
  });
  app = Fastify();
  app.decorate('db', db);
  app.decorate('gameData', gameData as GameData);
  await app.register(questRoutes);
  await app.register(contractRoutes);
});

afterEach(async () => {
  await app.close();
  db.close();
});

describe('v0.94 helper guide art', () => {
  it('ships 16 guide icons and the robot portrait at runtime sizes', () => {
    const dir = path.join(ROOT, 'client/assets/icons/ui/guide');
    const names = [
      'quest_prologue',
      'quest_story',
      'quest_profession',
      'quest_faction',
      'quest_side',
      'contract_cargo',
      'contract_kill',
      'contract_repair',
      'contract_caravan',
      'mech_combat',
      'mech_survival',
      'mech_city',
      'mech_craft',
      'mech_inventory',
      'mech_travel',
      'mech_hotkeys',
      'helper_robot',
    ];
    for (const name of names) {
      const file = path.join(dir, `${name}.png`);
      expect(fs.existsSync(file), name).toBe(true);
      expect(pngHeader(file), name).toEqual({ width: 96, height: 96, colorType: 6 });
      expect(fs.statSync(file).size, name).toBeGreaterThan(500);
    }
    const hero = path.join(ROOT, 'client/assets/helper/helper_robot.png');
    expect(fs.existsSync(hero)).toBe(true);
    expect(pngHeader(hero)).toEqual({ width: 640, height: 640, colorType: 2 });
    expect(fs.statSync(hero).size).toBeGreaterThan(50_000);
    expect(fs.existsSync(path.join(ROOT, 'scripts/cut-helper-art.py'))).toBe(true);
  });

  it('enriches quest reward items and fetch objectives for icons and tooltips', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/quests?lang=ru' });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      available: QuestLike[];
      active: QuestLike[];
      completed: QuestLike[];
    };
    const all = [...body.available, ...body.active, ...body.completed];
    const wake = all.find((quest) => quest.questId === 'wake_up');
    expect(wake?.rewards.items.length).toBeGreaterThan(0);
    const jacket = wake?.rewards.items.find(
      (item) => item.itemId === 'leather_jacket',
    );
    expect(jacket).toMatchObject({
      nameKey: 'item.leather_jacket.name',
      iconImage: '/assets/icons/equipment/leather_jacket.png',
    });
    const basics = all.find((quest) => quest.questId === 'workshop_basics');
    const rope = basics?.objectives.find((obj) => obj.targetId === 'rope');
    expect(rope?.targetIconImage).toBe('/assets/icons/loot/rope.png');
  });

  it('enriches contract reward items, kind and target metadata', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/contracts?lang=ru' });
    expect(res.statusCode).toBe(200);
    const contracts = (res.json() as { contracts: ContractLike[] }).contracts;
    const rats = contracts.find((entry) => entry.contractId === 'zarya_rats');
    expect(rats?.kind).toBe('kill');
    expect(rats?.targetNameKey).toBeTruthy();
    const bandage = rats?.rewards.items.find((item) => item.itemId === 'bandage');
    expect(bandage).toMatchObject({
      nameKey: 'item.bandage.name',
      iconImage: '/assets/icons/loot/bandage.png',
    });
    updateCharacter(db, { id: 1, location_id: 'soviet_base' });
    setReputation(db, 'soviet', -5);
    const baseRes = await app.inject({ method: 'GET', url: '/api/contracts?lang=ru' });
    const baseContracts = (baseRes.json() as { contracts: ContractLike[] }).contracts;
    const repair = baseContracts.find((entry) => entry.contractId === 'repair_soviet');
    expect(repair?.repairTargetId).toBe('repair_robot');
    expect(repair?.rewards.items).toEqual([]);
  });
});
