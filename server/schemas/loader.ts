import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { WorldFileSchema, type WorldFile } from './world';
import { ItemsFileSchema, type ItemsFile } from './items';
import { ArmorSetsFileSchema, type ArmorSetsFile } from './armor-sets';
import { MobsFileSchema, type MobsFile } from './mobs';
import { BattlePhrasesFileSchema, type BattlePhrasesFile } from './battle_phrases';
import { I18nFileSchema, type I18nFile } from './i18n';
import { BattleConfigSchema, type BattleConfig } from './battle_config';
import { LevelTableSchema, type LevelTable } from './level_table';
import { ShopsFileSchema, type ShopsFile } from './shops';
import { NpcsFileSchema, type NpcsFile } from './npcs';
import { PerksFileSchema, type PerksFile } from './perks';
import { ProfessionsFileSchema, type ProfessionsFile } from './professions';
import { AbilitiesFileSchema, type AbilitiesFile } from './abilities';
import { GmEventsFileSchema, type GmEventsFile } from './gm-events';
import { ActivitiesFileSchema, type ActivitiesFile } from './activities';
import { MilitaryRanksFileSchema, type MilitaryRanksFile } from './military-ranks';
import { ContractsFileSchema, type ContractsFile } from './contracts';
import { WorldEventsFileSchema, type WorldEventsFile } from './world_events';
import { createDungeonsFileSchema, type DungeonsFile } from './dungeons';
import { createMissionsFileSchema, type MissionsFile } from './missions';
import {
  createQuestsFileSchema,
  targetsForType,
  type QuestsFile,
  type QuestTargetRefs,
} from './quests';
import {
  createRecipesFileSchema,
  type RecipesFile,
} from './recipes';

function readJson(filePath: string): unknown {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function formatZodError(err: z.ZodError): string {
  return err.issues
    .map(i => `  • ${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('\n');
}

export type GameData = {
  world: WorldFile;
  items: ItemsFile;
  // v0.6 armor sets; optional so partial test fixtures stay valid.
  armorSets?: ArmorSetsFile;
  mobs: MobsFile;
  phrases: BattlePhrasesFile;
  i18n: { ru: I18nFile; en: I18nFile };
  battleConfig: BattleConfig;
  levelTable: LevelTable;
  shops: ShopsFile;
  npcs: NpcsFile;
  perks: PerksFile;
  professions: ProfessionsFile;
  abilities: AbilitiesFile;
  quests: QuestsFile;
  dungeons: DungeonsFile;
  recipes: RecipesFile;
  // v0.6-LANb: optional so test fixtures that cast a partial object stay valid.
  gmEvents?: GmEventsFile;
  // v0.6-LAN3: world/economy layer.
  contracts?: ContractsFile;
  worldEvents?: WorldEventsFile;
  // v0.6: enlistment-office missions; optional for partial test fixtures.
  missions?: MissionsFile;
  // v0.6: scenario-master activity templates; optional for partial fixtures.
  activities?: ActivitiesFile;
  // v0.6: enlistment-office rank ladder; optional for partial fixtures.
  militaryRanks?: MilitaryRanksFile;
};

export function loadGameData(dataDir: string): GameData {
  const world = WorldFileSchema.parse(readJson(path.join(dataDir, 'world.json')));
  const items = ItemsFileSchema.parse(readJson(path.join(dataDir, 'items.json')));
  const armorSets = ArmorSetsFileSchema.parse(readJson(path.join(dataDir, 'armor-sets.json')));
  const mobs = MobsFileSchema.parse(readJson(path.join(dataDir, 'mobs.json')));
  const phrases = BattlePhrasesFileSchema.parse(readJson(path.join(dataDir, 'battle_phrases.json')));
  const ru = I18nFileSchema.parse(readJson(path.join(dataDir, 'i18n', 'ru.json')));
  const en = I18nFileSchema.parse(readJson(path.join(dataDir, 'i18n', 'en.json')));
  const battleConfig = BattleConfigSchema.parse(readJson(path.join(dataDir, 'config', 'battle.json')));
  const levelTable = LevelTableSchema.parse(readJson(path.join(dataDir, 'level_table.json')));
  const shops = ShopsFileSchema.parse(readJson(path.join(dataDir, 'shops.json')));
  const npcs = NpcsFileSchema.parse(readJson(path.join(dataDir, 'npcs.json')));
  const perks = PerksFileSchema.parse(readJson(path.join(dataDir, 'perks.json')));
  const professions = ProfessionsFileSchema.parse(
    readJson(path.join(dataDir, 'professions.json')),
  );
  const abilities = AbilitiesFileSchema.parse(
    readJson(path.join(dataDir, 'abilities.json')),
  );
  const gmEvents = GmEventsFileSchema.parse(readJson(path.join(dataDir, 'gm-events.json')));
  const activities = ActivitiesFileSchema.parse(readJson(path.join(dataDir, 'activities.json')));
  const militaryRanks = MilitaryRanksFileSchema.parse(
    readJson(path.join(dataDir, 'military-ranks.json')),
  );
  const contracts = ContractsFileSchema.parse(readJson(path.join(dataDir, 'contracts.json')));
  const worldEvents = WorldEventsFileSchema.parse(
    readJson(path.join(dataDir, 'world-events.json')),
  );
  const quests = createQuestsFileSchema({
    mobIds: new Set(mobs.mobs.map((mob) => mob.id)),
    itemIds: new Set(items.items.map((item) => item.id)),
    locationIds: new Set(world.locations.map((location) => location.id)),
    npcIds: new Set(npcs.npcs.map((npc) => npc.id)),
  }).parse(readJson(path.join(dataDir, 'quests.json')));
  const dungeons = createDungeonsFileSchema({
    locationIds: new Set(world.locations.map((location) => location.id)),
    mobIds: new Set(mobs.mobs.map((mob) => mob.id)),
    itemIds: new Set(items.items.map((item) => item.id)),
  }).parse(readJson(path.join(dataDir, 'dungeons.json')));
  const missions = createMissionsFileSchema({
    locationIds: new Set(world.locations.map((location) => location.id)),
    cityIds: new Set(
      world.locations
        .filter((location) => location.type === 'city' || location.missionOffice)
        .map((location) => location.id),
    ),
    mobIds: new Set(mobs.mobs.map((mob) => mob.id)),
    itemIds: new Set(items.items.map((item) => item.id)),
  }).parse(readJson(path.join(dataDir, 'missions.json')));
  const recipes = createRecipesFileSchema({
    itemIds: new Set(items.items.map((item) => item.id)),
    professionIds: new Set(professions.professions.map((profession) => profession.id)),
  }).parse(readJson(path.join(dataDir, 'recipes.json')));

  crossValidate({
    world,
    items,
    armorSets,
    mobs,
    phrases,
    i18n: { ru, en },
    battleConfig,
    levelTable,
    shops,
    npcs,
    perks,
    professions,
    abilities,
    quests,
    dungeons,
    recipes,
    gmEvents,
    activities,
    militaryRanks,
    contracts,
    worldEvents,
    missions,
  });
  return {
    world,
    items,
    armorSets,
    mobs,
    phrases,
    i18n: { ru, en },
    battleConfig,
    levelTable,
    shops,
    npcs,
    perks,
    professions,
    abilities,
    quests,
    dungeons,
    recipes,
    gmEvents,
    activities,
    militaryRanks,
    contracts,
    worldEvents,
    missions,
  };
}

export function crossValidate(data: GameData): void {
  const errors: string[] = [];
  const itemIds = new Set(data.items.items.map(i => i.id));
  const mobIds = new Set(data.mobs.mobs.map(m => m.id));
  const i18nLangs = Object.keys(data.i18n) as ('ru' | 'en')[];

  // 1. Спавн ссылается на существующих мобов
  for (const loc of data.world.locations) {
    for (const s of loc.spawnTable) {
      if (!mobIds.has(s.mobId)) {
        errors.push(`world.${loc.id}.spawnTable: неизвестный mobId ${s.mobId}`);
      }
    }
  }

  // 2. Лут мобов ссылается на существующие предметы
  for (const mob of data.mobs.mobs) {
    const all = [...mob.loot.guaranteed, ...mob.loot.rare];
    for (const entry of all) {
      if (!itemIds.has(entry.itemId)) {
        errors.push(`mobs.${mob.id}.loot: неизвестный itemId ${entry.itemId}`);
      }
    }
  }

  // 2a. v0.6 armor sets: five armor pieces, one per slot, and the reverse link
  // from every set item back to its set.
  const itemById = new Map(data.items.items.map((item) => [item.id, item]));
  const setIds = new Set((data.armorSets?.sets ?? []).map((set) => set.id));
  for (const set of data.armorSets?.sets ?? []) {
    const slots = new Set<string>();
    for (const itemId of set.items) {
      const item = itemById.get(itemId);
      if (!item) {
        errors.push(`armorSets.${set.id}: неизвестный itemId ${itemId}`);
        continue;
      }
      if (item.type !== 'armor') {
        errors.push(`armorSets.${set.id}: ${itemId} не armor`);
        continue;
      }
      if (item.setId !== set.id) {
        errors.push(`armorSets.${set.id}: у ${itemId} setId=${item.setId ?? '(none)'}`);
      }
      if (item.level !== set.level) {
        errors.push(`armorSets.${set.id}: ${itemId} level ${item.level} != ${set.level}`);
      }
      if (slots.has(item.slot)) {
        errors.push(`armorSets.${set.id}: два предмета в слоте ${item.slot}`);
      }
      slots.add(item.slot);
    }
    if (slots.size !== 5) {
      errors.push(`armorSets.${set.id}: нужно 5 слотов, найдено ${slots.size}`);
    }
  }
  for (const item of data.items.items) {
    if (item.type === 'armor' && item.setId && !setIds.has(item.setId)) {
      errors.push(`items.${item.id}: неизвестный setId ${item.setId}`);
    }
  }

  // 2b. Для каждого weapon.ammoType есть ammo-предмет этого типа
  const ammoTypes = new Set(
    data.items.items.flatMap(i => (i.type === 'ammo' ? [i.ammoType] : [])),
  );
  for (const item of data.items.items) {
    if (item.type === 'weapon' && item.ammoType && !ammoTypes.has(item.ammoType)) {
      errors.push(`items.${item.id}: нет ammo-предмета типа ${item.ammoType}`);
    }
  }

  // 2c. Предупреждение: моб спавнится в локации, чей levelRange не покрывает его уровень
  const mobById = new Map(data.mobs.mobs.map(m => [m.id, m]));
  for (const loc of data.world.locations) {
    const [min, max] = loc.levelRange;
    for (const s of loc.spawnTable) {
      const mob = mobById.get(s.mobId);
      if (mob && mob.level > 1 && (mob.level < min || mob.level > max)) {
        console.warn(`⚠️  world.${loc.id}: моб ${mob.id} (ур. ${mob.level}) вне levelRange [${min}, ${max}]`);
      }
    }
  }

  // 3. Все i18n-ключи из данных присутствуют во всех языках
  const requiredKeys = new Set<string>();
  for (const loc of data.world.locations) {
    requiredKeys.add(loc.nameKey);
    requiredKeys.add(loc.descriptionKey);
    loc.ambientKeys.forEach(k => requiredKeys.add(k));
  }
  for (const item of data.items.items) {
    requiredKeys.add(item.nameKey);
    requiredKeys.add(item.descriptionKey);
  }
  for (const set of data.armorSets?.sets ?? []) {
    requiredKeys.add(set.nameKey);
  }
  for (const mob of data.mobs.mobs) {
    requiredKeys.add(mob.nameKey);
    if (mob.descriptionKey) requiredKeys.add(mob.descriptionKey);
  }
  for (const shop of data.shops.shops) {
    requiredKeys.add(shop.nameKey);
  }
  for (const npc of data.npcs.npcs) {
    requiredKeys.add(npc.nameKey);
    npc.dialogueKeys.forEach((k) => requiredKeys.add(k));
    npc.rumorKeys.forEach((k) => requiredKeys.add(k));
  }
  for (const perk of data.perks.perks) {
    requiredKeys.add(perk.nameKey);
    requiredKeys.add(perk.descriptionKey);
  }
  for (const profession of data.professions.professions) {
    requiredKeys.add(profession.nameKey);
    requiredKeys.add(profession.descriptionKey);
  }
  for (const ability of data.abilities.abilities) {
    requiredKeys.add(ability.nameKey);
    requiredKeys.add(ability.descriptionKey);
  }
  for (const quest of data.quests.quests) {
    requiredKeys.add(quest.nameKey);
    requiredKeys.add(quest.descriptionKey);
    for (const objective of quest.objectives) {
      requiredKeys.add(objective.descriptionKey);
    }
  }
  for (const dungeon of data.dungeons.dungeons) {
    requiredKeys.add(dungeon.nameKey);
    requiredKeys.add(dungeon.descriptionKey);
    for (const room of dungeon.rooms) {
      requiredKeys.add(room.nameKey);
    }
    if (dungeon.mine?.boss) requiredKeys.add(dungeon.mine.boss.nameKey);
  }
  for (const mission of data.missions?.missions ?? []) {
    requiredKeys.add(mission.nameKey);
    requiredKeys.add(mission.descriptionKey);
    for (const room of mission.rooms) {
      requiredKeys.add(room.nameKey);
    }
  }
  for (const recipe of data.recipes.recipes) {
    requiredKeys.add(recipe.nameKey);
    requiredKeys.add(recipe.descriptionKey);
  }
  for (const event of data.gmEvents?.events ?? []) {
    requiredKeys.add(event.nameKey);
    requiredKeys.add(event.descriptionKey);
  }
  for (const template of data.activities?.templates ?? []) {
    requiredKeys.add(template.titleKey);
    requiredKeys.add(template.descriptionKey);
  }
  for (const rank of data.militaryRanks?.ranks ?? []) {
    requiredKeys.add(rank.nameKey);
  }
  for (const rank of data.militaryRanks?.ranks ?? []) {
    const perk = data.perks.perks.find((entry) => entry.id === rank.perkId);
    if (!perk) {
      errors.push(`military.${rank.id}: неизвестный perkId ${rank.perkId}`);
    } else if (perk.branch !== 'military' || !perk.autoGranted) {
      errors.push(`military.${rank.id}: ${rank.perkId} должен быть military и autoGranted`);
    }
  }
  for (const contract of data.contracts?.contracts ?? []) {
    requiredKeys.add(contract.nameKey);
    requiredKeys.add(contract.descriptionKey);
  }
  for (const event of data.worldEvents?.events ?? []) {
    requiredKeys.add(event.nameKey);
    requiredKeys.add(event.descriptionKey);
  }

  for (const lang of i18nLangs) {
    const dict = data.i18n[lang];
    for (const key of requiredKeys) {
      if (!dict[key]) errors.push(`i18n.${lang}: отсутствует ключ ${key}`);
    }
  }

  // 4. Фразы боя: все варианты во всех языках + все плейсхолдеры
  for (const [category, cfg] of Object.entries(data.phrases.categories)) {
    for (let i = 1; i <= cfg.minVariants; i++) {
      const key = `${category}.${i}`;
      for (const lang of i18nLangs) {
        const text = data.i18n[lang][key];
        if (!text) {
          errors.push(`i18n.${lang}: отсутствует фраза ${key}`);
          continue;
        }
        for (const ph of cfg.placeholders) {
          if (!text.includes(`{${ph}}`)) {
            errors.push(`i18n.${lang}: фраза ${key} не содержит {${ph}}`);
          }
        }
      }
    }
  }

  // 5. Level table covers levels 1..10 without gaps; mob levels within 1..10
  const levelsPresent = new Set(data.levelTable.levels.map((l) => l.level));
  for (let lvl = 1; lvl <= 10; lvl++) {
    if (!levelsPresent.has(lvl)) {
      errors.push(`level_table: нет строки для уровня ${lvl}`);
    }
  }
  for (const mob of data.mobs.mobs) {
    if (mob.level > 10) {
      console.warn(`⚠️  mobs.${mob.id}: level ${mob.level} выше 10 — вне level_table`);
    }
  }

  // 6. Stage 8: shops and NPCs cross-references
  const locById = new Map(data.world.locations.map((l) => [l.id, l]));
  const shopIds = new Set(data.shops.shops.map((s) => s.id));
  const npcIds = new Set(data.npcs.npcs.map((n) => n.id));

  for (const loc of data.world.locations) {
    if (loc.shopId && !shopIds.has(loc.shopId)) {
      errors.push(`world.${loc.id}: неизвестный shopId ${loc.shopId}`);
    }
    for (const npcId of loc.npcIds) {
      if (!npcIds.has(npcId)) {
        errors.push(`world.${loc.id}: неизвестный npcId ${npcId}`);
      }
    }
  }
  for (const shop of data.shops.shops) {
    const loc = locById.get(shop.locationId);
    if (!loc) {
      errors.push(`shops.${shop.id}: неизвестная locationId ${shop.locationId}`);
    } else if (loc.type !== 'city' && loc.type !== 'camp') {
      errors.push(`shops.${shop.id}: locationId ${shop.locationId} не city и не camp (type=${loc.type})`);
    }
    for (const entry of shop.stock) {
      if (!itemIds.has(entry.itemId)) {
        errors.push(`shops.${shop.id}.stock: неизвестный itemId ${entry.itemId}`);
      }
    }
  }
  for (const npc of data.npcs.npcs) {
    if (!locById.has(npc.locationId)) {
      errors.push(`npcs.${npc.id}: неизвестная locationId ${npc.locationId}`);
    }
  }

  // 7. v0.2-C1a: quests reference NPCs, items and objective targets.
  // v0.2-C1c: previousQuests must point at quests that exist.
  const questById = new Map(data.quests.quests.map((quest) => [quest.id, quest]));
  const questRefs: QuestTargetRefs = {
    mobIds,
    itemIds,
    locationIds: new Set(locById.keys()),
    npcIds,
  };
  for (const quest of data.quests.quests) {
    if (!npcIds.has(quest.giverNpcId)) {
      errors.push(`quests.${quest.id}: неизвестный giverNpcId ${quest.giverNpcId}`);
    }
    for (const previous of quest.requirements.previousQuests ?? []) {
      if (!questById.has(previous)) {
        errors.push(`quests.${quest.id}: неизвестный previousQuest ${previous}`);
      }
    }
    for (const reward of quest.rewards.items) {
      if (!itemIds.has(reward.itemId)) {
        errors.push(`quests.${quest.id}.rewards: неизвестный itemId ${reward.itemId}`);
      }
    }
    for (const objective of quest.objectives) {
      if (!targetsForType(objective.type, questRefs).has(objective.targetId)) {
        errors.push(
          `quests.${quest.id}: неизвестный targetId ${objective.targetId} для типа ${objective.type}`,
        );
      }
    }
  }

  // 8. v0.2-C2a: dungeons reference existing locations, mobs and items.
  for (const dungeon of data.dungeons.dungeons) {
    if (!locById.has(dungeon.locationId)) {
      errors.push(`dungeons.${dungeon.id}: неизвестная locationId ${dungeon.locationId}`);
    }
    for (const room of dungeon.rooms) {
      for (const mobId of room.mobIds) {
        if (!mobIds.has(mobId)) {
          errors.push(`dungeons.${dungeon.id}: неизвестный mobId ${mobId}`);
        }
      }
      for (const loot of room.guaranteedLoot ?? []) {
        if (!itemIds.has(loot.itemId)) {
          errors.push(`dungeons.${dungeon.id}: неизвестный itemId ${loot.itemId}`);
        }
      }
    }
    for (const mobId of dungeon.mine?.boss?.mobIds ?? []) {
      if (!mobIds.has(mobId)) {
        errors.push(`dungeons.${dungeon.id}: неизвестный mobId босса ${mobId}`);
      }
    }
    for (const loot of dungeon.mine?.boss?.guaranteedLoot ?? []) {
      if (!itemIds.has(loot.itemId)) {
        errors.push(`dungeons.${dungeon.id}: неизвестный itemId босса ${loot.itemId}`);
      }
    }
  }

  // 8a. v0.6: activity template mobs must exist.
  for (const template of data.activities?.templates ?? []) {
    for (const mobId of template.mobIds) {
      if (!mobIds.has(mobId)) {
        errors.push(`activities.${template.id}: неизвестный mobId ${mobId}`);
      }
    }
  }

  // 8b. v0.6: mission offices are cities, the battlefield/mobs/items exist and
  // the reward faction is one of the four known factions.
  const factionIds = new Set(['soviet', 'usa', 'europe', 'china']);
  for (const mission of data.missions?.missions ?? []) {
    const office = locById.get(mission.officeLocationId);
    if (!office || (office.type !== 'city' && !office.missionOffice)) {
      errors.push(`missions.${mission.id}: officeLocationId ${mission.officeLocationId} не город`);
    }
    if (!locById.has(mission.battleLocationId)) {
      errors.push(`missions.${mission.id}: неизвестная battleLocationId ${mission.battleLocationId}`);
    }
    if (!factionIds.has(mission.factionId)) {
      errors.push(`missions.${mission.id}: неизвестная factionId ${mission.factionId}`);
    }
    for (const room of mission.rooms) {
      for (const mobId of room.mobIds) {
        if (!mobIds.has(mobId)) errors.push(`missions.${mission.id}: неизвестный mobId ${mobId}`);
      }
    }
    for (const entry of [...mission.kit, ...mission.rewards.items]) {
      if (!itemIds.has(entry.itemId)) {
        errors.push(`missions.${mission.id}: неизвестный itemId ${entry.itemId}`);
      }
    }
  }

  // 9. v0.2-C6a: recipes reference existing items and professions.
  const professionIds = new Set(data.professions.professions.map((profession) => profession.id));
  for (const recipe of data.recipes.recipes) {
    for (const input of recipe.inputs) {
      if (!itemIds.has(input.itemId)) {
        errors.push(`recipes.${recipe.id}: неизвестный input.itemId ${input.itemId}`);
      }
    }
    if (!itemIds.has(recipe.output.itemId)) {
      errors.push(`recipes.${recipe.id}: неизвестный output.itemId ${recipe.output.itemId}`);
    }
    if (
      recipe.requirements.profession !== undefined &&
      !professionIds.has(recipe.requirements.profession)
    ) {
      errors.push(
        `recipes.${recipe.id}: неизвестная profession ${recipe.requirements.profession}`,
      );
    }
  }

  // 10. v0.3: trainer NPCs sell existing recipes and stand in a city.
  const recipeIds = new Set(data.recipes.recipes.map((recipe) => recipe.id));
  for (const item of data.items.items) {
    if (item.type === 'recipe' && !recipeIds.has(item.recipeId)) {
      errors.push(`items.${item.id}: неизвестный recipeId ${item.recipeId}`);
    }
  }
  for (const npc of data.npcs.npcs) {
    for (const entry of npc.training) {
      if (!recipeIds.has(entry.recipeId)) {
        errors.push(`npcs.${npc.id}: неизвестный training.recipeId ${entry.recipeId}`);
      }
    }
    if (npc.training.length > 0) {
      const location = locById.get(npc.locationId);
      if (location && location.type !== 'city') {
        errors.push(`npcs.${npc.id}: тренер должен находиться в городе`);
      }
    }
  }

  // 11. v0.6-LAN3: contracts and world events reference existing data.
  for (const contract of data.contracts?.contracts ?? []) {
    if (!locById.has(contract.locationId)) {
      errors.push(`contracts.${contract.id}: unknown locationId ${contract.locationId}`);
    }
    if (contract.destinationId && !locById.has(contract.destinationId)) {
      errors.push(`contracts.${contract.id}: unknown destinationId ${contract.destinationId}`);
    }
    if (contract.kind === 'kill' && !mobIds.has(contract.targetId)) {
      errors.push(`contracts.${contract.id}: unknown mob targetId ${contract.targetId}`);
    }
    if (contract.kind === 'deliver' && !itemIds.has(contract.targetId)) {
      errors.push(`contracts.${contract.id}: unknown item targetId ${contract.targetId}`);
    }
    for (const item of contract.rewards.items) {
      if (!itemIds.has(item.itemId)) {
        errors.push(`contracts.${contract.id}.rewards: unknown itemId ${item.itemId}`);
      }
    }
    if (contract.cargo && !itemIds.has(contract.cargo.itemId)) {
      errors.push(`contracts.${contract.id}.cargo: unknown itemId ${contract.cargo.itemId}`);
    }
  }

  if (errors.length > 0) {
    throw new Error(
      `Ошибки валидации данных (${errors.length}):\n${errors.join('\n')}`,
    );
  }
}
