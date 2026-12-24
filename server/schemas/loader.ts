import fs from 'node:fs';
import { calcHpMax } from '../game/entities/derived-formulas';
import path from 'node:path';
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
import { TrainingFileSchema, type TrainingFile } from './training';
import {
  FactionBlueprintsFileSchema,
  type FactionBlueprintsFile,
} from './faction-blueprints';
import {
  LabBlueprintsFileSchema,
  type LabBlueprintsFile,
} from './lab-blueprints';
import {
  LibraryBlueprintsFileSchema,
  type LibraryBlueprintsFile,
} from './library-blueprints';
import { PerksFileSchema, type PerksFile } from './perks';
import { ProfessionsFileSchema, type ProfessionsFile } from './professions';
import { AbilitiesFileSchema, type AbilitiesFile } from './abilities';
import { GmEventsFileSchema, type GmEventsFile } from './gm-events';
import { ActivitiesFileSchema, type ActivitiesFile } from './activities';
import { InterludesFileSchema, type InterludesFile } from './interludes';
import { ExpeditionsFileSchema, type ExpeditionsFile } from './expeditions';
import { MilitaryRanksFileSchema, type MilitaryRanksFile } from './military-ranks';
import { AchievementsFileSchema, type AchievementsFile } from './achievements';
import { ContractsFileSchema, type ContractsFile } from './contracts';
import { ProfessionRanksFileSchema, type ProfessionRanksFile } from './profession-ranks';
import {
  ServerConfigSchema,
  applyServerOverrides,
  defaultServerConfig,
  type ServerConfig,
} from './server-config';
import { WorldEventsFileSchema, type WorldEventsFile } from './world_events';
import { TeleportsFileSchema, type TeleportsFile } from './teleports';
import { SectorsFileSchema, type SectorsFile } from './sectors';
import { MissionStoreFileSchema, type MissionStoreFile } from './mission-store';
import {
  ALL_FACTIONS,
  FACTION_IDS,
  GUILD_IDS,
  PATROL_MOB_IDS,
  type TerritorialFactionDef,
} from '../data/factions';
import { createDungeonsFileSchema, type DungeonsFile } from './dungeons';
import { createBlockadesFileSchema, type BlockadesFile } from './blockades';
import { createMineCatalogFileSchema, type MineCatalogFile } from './mines';
import { generateMineDungeons } from '../game/dungeons/mine-generator';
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

/**
 * The server tuning file is JSONC so a human can document knobs inline.
 * Comments are stripped without touching string contents (for example URLs).
 */
function stripJsonComments(source: string): string {
  let result = '';
  let inString = false;
  let escaped = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    const next = source[i + 1];

    if (inLineComment) {
      if (char === '\n') {
        inLineComment = false;
        result += char;
      } else {
        result += ' ';
      }
      continue;
    }

    if (inBlockComment) {
      if (char === '*' && next === '/') {
        inBlockComment = false;
        result += '  ';
        i += 1;
      } else {
        result += char === '\n' ? '\n' : ' ';
      }
      continue;
    }

    if (inString) {
      result += char;
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      result += char;
      continue;
    }

    if (char === '/' && next === '/') {
      inLineComment = true;
      result += '  ';
      i += 1;
      continue;
    }

    if (char === '/' && next === '*') {
      inBlockComment = true;
      result += '  ';
      i += 1;
      continue;
    }

    result += char;
  }

  return result;
}

function readJsonc(filePath: string): unknown {
  return JSON.parse(stripJsonComments(fs.readFileSync(filePath, 'utf8')));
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
  // v0.26: workshop training catalog; optional for partial test fixtures.
  training?: TrainingFile;
  // v0.32: faction blueprints sold for front tokens; optional for fixtures.
  factionBlueprints?: FactionBlueprintsFile;
  // v0.98: Integral lab blueprints for energy/plasma/Gauss weapons.
  labBlueprints?: LabBlueprintsFile;
  // v1.51: city library one-use recipes for level 1-6 weapons and armor.
  libraryBlueprints?: LibraryBlueprintsFile;
  perks: PerksFile;
  professions: ProfessionsFile;
  // v0.6 Spec-15: shared profession rank ladder.
  professionRanks: ProfessionRanksFile;
  abilities: AbilitiesFile;
  quests: QuestsFile;
  dungeons: DungeonsFile;
  // v0.11: fixed world blockades and the deterministic mine catalog.
  blockades?: BlockadesFile;
  mineCatalog?: MineCatalogFile;
  recipes: RecipesFile;
  // v0.6-LANb: optional so test fixtures that cast a partial object stay valid.
  gmEvents?: GmEventsFile;
  // v0.6-LAN3: world/economy layer.
  contracts?: ContractsFile;
  worldEvents?: WorldEventsFile;
  // v0.38: paid teleport network; optional for partial test fixtures.
  teleports?: TeleportsFile;
  // v0.51: named map sectors; optional for partial test fixtures.
  sectors?: SectorsFile;
  // v0.6: enlistment-office missions; optional for partial test fixtures.
  missions?: MissionsFile;
  // v0.55: operation-token store; optional for partial test fixtures.
  missionStore?: MissionStoreFile;
  // v0.6: scenario-master activity templates; optional for partial fixtures.
  activities?: ActivitiesFile;
  // v0.61: interlude cards pushed into the player's session.
  interludes?: InterludesFile;
  // v0.63: procedural expeditions with modifiers.
  expeditions?: ExpeditionsFile;
  // v0.6: enlistment-office rank ladder; optional for partial fixtures.
  militaryRanks?: MilitaryRanksFile;
  achievements?: AchievementsFile;
  // v0.7: server tuning file (balance/spawn/runtime limits).
  serverConfig: ServerConfig;
};

function isBalancedJson(value: string): boolean {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (const char of value) {
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
    } else if (char === '[' || char === '{') {
      depth += 1;
    } else if (char === ']' || char === '}') {
      depth -= 1;
    }
  }
  return depth === 0 && !inString;
}

function stripInlineComment(value: string): string {
  let inString = false;
  let escaped = false;
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '#' && (i === 0 || /\s/.test(value[i - 1]))) {
      return value.slice(0, i);
    }
  }
  return value;
}

function parseConfValue(raw: string): unknown {
  const value = stripInlineComment(raw).trim();
  if (value === '') return '';
  try {
    return JSON.parse(value);
  } catch {
    // Unquoted strings (host names, log levels) are valid INI-style values.
    return value;
  }
}

/** Minimal INI-style parser: [section.sub], key = value, # comments. */
function parseServerConf(source: string): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  let current: Record<string, unknown> = root;
  const lines = source.split(/\r?\n/);

  const sectionFor = (name: string): Record<string, unknown> => {
    let node = root;
    for (const part of name.split('.')) {
      const existing = node[part];
      if (!existing || typeof existing !== 'object' || Array.isArray(existing)) {
        node[part] = {};
      }
      node = node[part] as Record<string, unknown>;
    }
    return node;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;

    if (line.startsWith('[') && line.endsWith(']')) {
      current = sectionFor(line.slice(1, -1).trim());
      continue;
    }

    const eq = line.indexOf('=');
    if (eq <= 0) {
      throw new Error(`server.conf:${i + 1}: expected "key = value"`);
    }
    const key = line.slice(0, eq).trim();
    let raw = line.slice(eq + 1).trim();

    // Arrays/objects may span several lines; keep reading until brackets close.
    while ((raw.startsWith('[') || raw.startsWith('{')) && !isBalancedJson(raw)) {
      i += 1;
      if (i >= lines.length) {
        throw new Error(`server.conf:${i}: unterminated value for "${key}"`);
      }
      raw += `\n${lines[i]}`;
    }

    current[key] = parseConfValue(raw);
  }

  return root;
}

/**
 * Reads data/config/server.conf (INI-style) or the legacy server.json.
 * A missing file yields safe defaults.
 */
export function loadServerConfig(dataDir: string): ServerConfig {
  const confFile = path.join(dataDir, 'config', 'server.conf');
  if (fs.existsSync(confFile)) {
    return ServerConfigSchema.parse(
      parseServerConf(fs.readFileSync(confFile, 'utf8')),
    );
  }
  const jsonFile = path.join(dataDir, 'config', 'server.json');
  if (!fs.existsSync(jsonFile)) return defaultServerConfig();
  return ServerConfigSchema.parse(readJsonc(jsonFile));
}

export function loadGameData(
  dataDir: string,
  serverConfig: ServerConfig = loadServerConfig(dataDir),
): GameData {
  const world = WorldFileSchema.parse(readJson(path.join(dataDir, 'world.json')));

  const items = ItemsFileSchema.parse(readJson(path.join(dataDir, 'items.json')));
  const armorSets = ArmorSetsFileSchema.parse(readJson(path.join(dataDir, 'armor-sets.json')));
  const mobs = MobsFileSchema.parse(readJson(path.join(dataDir, 'mobs.json')));
  const phrases = BattlePhrasesFileSchema.parse(readJson(path.join(dataDir, 'battle_phrases.json')));
  const ru = I18nFileSchema.parse(readJson(path.join(dataDir, 'i18n', 'ru.json')));
  const en = I18nFileSchema.parse(readJson(path.join(dataDir, 'i18n', 'en.json')));
  const rawBattle = readJson(path.join(dataDir, 'config', 'battle.json')) as Record<string, unknown>;
  const battleConfig = BattleConfigSchema.parse(
    applyServerOverrides(rawBattle, serverConfig),
  );
  const levelTable = LevelTableSchema.parse(readJson(path.join(dataDir, 'level_table.json')));
  const shops = ShopsFileSchema.parse(readJson(path.join(dataDir, 'shops.json')));
  const npcs = NpcsFileSchema.parse(readJson(path.join(dataDir, 'npcs.json')));
  const training = TrainingFileSchema.parse(readJson(path.join(dataDir, 'training.json')));
  const factionBlueprints = FactionBlueprintsFileSchema.parse(
    readJson(path.join(dataDir, 'faction-blueprints.json')),
  );
  const labBlueprints = LabBlueprintsFileSchema.parse(
    readJson(path.join(dataDir, 'lab-blueprints.json')),
  );
  const libraryBlueprints = LibraryBlueprintsFileSchema.parse(
    readJson(path.join(dataDir, 'library-blueprints.json')),
  );
  const perks = PerksFileSchema.parse(readJson(path.join(dataDir, 'perks.json')));
  const professions = ProfessionsFileSchema.parse(
    readJson(path.join(dataDir, 'professions.json')),
  );
  const professionRanks = ProfessionRanksFileSchema.parse(
    readJson(path.join(dataDir, 'profession-ranks.json')),
  );
  const abilities = AbilitiesFileSchema.parse(
    readJson(path.join(dataDir, 'abilities.json')),
  );
  const gmEvents = GmEventsFileSchema.parse(readJson(path.join(dataDir, 'gm-events.json')));
  const activities = ActivitiesFileSchema.parse(readJson(path.join(dataDir, 'activities.json')));
  const interludes = InterludesFileSchema.parse(
    readJson(path.join(dataDir, 'interludes.json')),
  );
  const expeditions = ExpeditionsFileSchema.parse(
    readJson(path.join(dataDir, 'expeditions.json')),
  );
  const militaryRanks = MilitaryRanksFileSchema.parse(
    readJson(path.join(dataDir, 'military-ranks.json')),
  );
  const achievements = AchievementsFileSchema.parse(
    readJson(path.join(dataDir, 'achievements.json')),
  );
  const contracts = ContractsFileSchema.parse(readJson(path.join(dataDir, 'contracts.json')));
  const worldEvents = WorldEventsFileSchema.parse(
    readJson(path.join(dataDir, 'world-events.json')),
  );
  const teleports = TeleportsFileSchema.parse(
    readJson(path.join(dataDir, 'teleports.json')),
  );
  const sectors = SectorsFileSchema.parse(
    readJson(path.join(dataDir, 'sectors.json')),
  );
  const missionStore = MissionStoreFileSchema.parse(
    readJson(path.join(dataDir, 'mission-store.json')),
  );
  const quests = createQuestsFileSchema({
    // v0.65: faction kill quests target code-level patrols, which are not in
    // data/mobs.json. The battle refId is the patrol id, so the kill hook works.
    mobIds: new Set([...mobs.mobs.map((mob) => mob.id), ...PATROL_MOB_IDS]),
    itemIds: new Set(items.items.map((item) => item.id)),
    locationIds: new Set(world.locations.map((location) => location.id)),
    npcIds: new Set(npcs.npcs.map((npc) => npc.id)),
    factionIds: new Set(FACTION_IDS),
  }).parse(readJson(path.join(dataDir, 'quests.json')));
  const rawDungeons = readJson(path.join(dataDir, 'dungeons.json')) as { dungeons: unknown[] };
  const mineCatalog = createMineCatalogFileSchema({
    locationIds: new Set(world.locations.map((location) => location.id)),
    mobIds: new Set(mobs.mobs.map((mob) => mob.id)),
    itemIds: new Set(items.items.map((item) => item.id)),
    dungeonIds: new Set(
      (rawDungeons.dungeons as Array<{ id: string }>).map((dungeon) => dungeon.id),
    ),
  }).parse(readJson(path.join(dataDir, 'mine-catalog.json')));
  const generatedMines = generateMineDungeons(mineCatalog.mines);
  const dungeons = createDungeonsFileSchema({
    locationIds: new Set(world.locations.map((location) => location.id)),
    mobIds: new Set(mobs.mobs.map((mob) => mob.id)),
    itemIds: new Set(items.items.map((item) => item.id)),
  }).parse({
    ...rawDungeons,
    dungeons: [...rawDungeons.dungeons, ...generatedMines],
  });
  const blockades = createBlockadesFileSchema({
    locationIds: new Set(world.locations.map((location) => location.id)),
    mobIds: new Set(mobs.mobs.map((mob) => mob.id)),
  }).parse(readJson(path.join(dataDir, 'blockades.json')));
  const missions = createMissionsFileSchema({
    locationIds: new Set(world.locations.map((location) => location.id)),
    cityIds: new Set(
      world.locations
        .filter((location) => location.type === 'city' || location.missionOffice)
        .map((location) => location.id),
    ),
    mobIds: new Set(mobs.mobs.map((mob) => mob.id)),
    itemIds: new Set(items.items.map((item) => item.id)),
    professionIds: new Set(professions.professions.map((profession) => profession.id)),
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
    training,
    factionBlueprints,
    labBlueprints,
    libraryBlueprints,
    perks,
    professions,
    professionRanks,
    abilities,
    quests,
    dungeons,
    blockades,
    mineCatalog,
    recipes,
    gmEvents,
    activities,
    interludes,
    expeditions,
    militaryRanks,
    achievements,
    contracts,
    worldEvents,
    teleports,
    sectors,
    missions,
    missionStore,
    serverConfig,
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
    training,
    factionBlueprints,
    labBlueprints,
    libraryBlueprints,
    perks,
    professions,
    professionRanks,
    abilities,
    quests,
    dungeons,
    blockades,
    mineCatalog,
    recipes,
    gmEvents,
    activities,
    interludes,
    expeditions,
    militaryRanks,
    achievements,
    contracts,
    worldEvents,
    teleports,
    sectors,
    missions,
    missionStore,
    serverConfig,
  };
}

/** Graph hops between locations, used by the teleport-distance contract. */
function locationDistances(world: WorldFile, fromId: string): Map<string, number> {
  const distances = new Map<string, number>([[fromId, 0]]);
  const queue = [fromId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const location = world.locations.find((entry) => entry.id === current);
    for (const connection of location?.connections ?? []) {
      if (distances.has(connection.to)) continue;
      distances.set(connection.to, (distances.get(current) ?? 0) + 1);
      queue.push(connection.to);
    }
  }
  return distances;
}

export function crossValidate(data: GameData): void {
  const errors: string[] = [];
  const itemIds = new Set(data.items.items.map(i => i.id));
  const mobIds = new Set(data.mobs.mobs.map(m => m.id));
  const i18nLangs = Object.keys(data.i18n) as ('ru' | 'en')[];

  // 0a. Сектора: каждое место ровно в одном секторе, у фракций есть база,
  // у нейтрального сектора — хаб, а центральный сектор содержит свободный город.
  if (data.sectors) {
    const locationById = new Map(data.world.locations.map((location) => [location.id, location]));
    const sectorById = new Map(data.sectors.sectors.map((sector) => [sector.id, sector]));
    const assigned = new Map<string, string>();
    for (const [locationId, sectorId] of Object.entries(data.sectors.assignments)) {
      const location = locationById.get(locationId);
      if (!location) {
        errors.push(`sectors.assignments: неизвестная локация ${locationId}`);
        continue;
      }
      const sector = sectorById.get(sectorId);
      if (!sector) {
        errors.push(`sectors.assignments.${locationId}: неизвестный сектор ${sectorId}`);
        continue;
      }
      assigned.set(locationId, sectorId);
    }
    for (const location of data.world.locations) {
      if (!assigned.has(location.id)) {
        errors.push(`sectors.assignments: локация ${location.id} не отнесена к сектору`);
      }
    }
    const members = new Map<string, string[]>();
    for (const [locationId, sectorId] of assigned) {
      const list = members.get(sectorId) ?? [];
      list.push(locationId);
      members.set(sectorId, list);
    }
    for (const sector of data.sectors.sectors) {
      const list = members.get(sector.id) ?? [];
      if (list.length === 0) {
        errors.push(`sectors.${sector.id}: пустой сектор`);
      }
      if (sector.kind === 'faction') {
        const faction = ALL_FACTIONS.find((entry) => entry.id === sector.factionId);
        if (!faction) {
          errors.push(`sectors.${sector.id}: неизвестная фракция ${sector.factionId}`);
        } else if (!list.includes(faction.baseLocationId)) {
          errors.push(
            `sectors.${sector.id}: сектор фракции ${sector.factionId} должен содержать базу ${faction.baseLocationId}`,
          );
        }
      }
      if (sector.kind === 'neutral' && sector.hubLocationId) {
        const hub = locationById.get(sector.hubLocationId);
        if (!hub) {
          errors.push(`sectors.${sector.id}: неизвестный хаб ${sector.hubLocationId}`);
        } else if (hub.type === 'city') {
          errors.push(`sectors.${sector.id}: хаб не может быть городом`);
        } else if (assigned.get(hub.id) !== sector.id) {
          errors.push(`sectors.${sector.id}: хаб ${hub.id} не входит в сектор`);
        }
      }
      if (sector.kind === 'central') {
        for (const locationId of list) {
          const location = locationById.get(locationId);
          if (location && !location.freeCity) {
            errors.push(
              `sectors.${sector.id}: центральный сектор содержит несвободную локацию ${locationId}`,
            );
          }
        }
      }
    }
    const freeCities = data.world.locations.filter((location) => location.freeCity);
    for (const city of freeCities) {
      const sectorId = assigned.get(city.id);
      const sector = sectorId ? sectorById.get(sectorId) : undefined;
      if (!sector || sector.kind !== 'central') {
        errors.push(`sectors: свободный город ${city.id} должен быть в центральном секторе`);
      }
    }
  }

  // 0. v1.00 world layout: every city is a low-level 1-3 hub, the neutral
  // start has a teleport pad 1-3 steps away, and each faction landing is a
  // 3-6 location 1-3 steps from its capital.
  for (const location of data.world.locations) {
    if (
      location.type === 'city' &&
      (location.levelRange[0] !== 1 || location.levelRange[1] !== 3)
    ) {
      errors.push(
        `world.${location.id}: город должен иметь levelRange [1, 3] (сейчас ${location.levelRange.join('-')})`,
      );
    }
  }
  if (data.teleports) {
    const byId = new Map(data.world.locations.map((location) => [location.id, location]));
    const fromStart = locationDistances(data.world, data.world.startLocationId);
    for (const route of data.teleports.routes) {
      const from = byId.get(route.from);
      const to = byId.get(route.to);
      if (!from) errors.push(`teleports.${route.id}: неизвестная локация ${route.from}`);
      if (!to) errors.push(`teleports.${route.id}: неизвестная локация ${route.to}`);
      if (from?.type === 'city' || to?.type === 'city') {
        errors.push(`teleports.${route.id}: телепорт не должен вести в город`);
      }
      const faction = ALL_FACTIONS.find((entry) => entry.id === route.factionId);
      if (!faction) {
        errors.push(`teleports.${route.id}: неизвестная фракция ${route.factionId}`);
        continue;
      }
      const fromBase = locationDistances(data.world, faction.baseLocationId);
      const inRing = (distance: number | undefined) =>
        distance !== undefined && distance >= 1 && distance <= 3;
      const fromNearStart = inRing(fromStart.get(route.from));
      const toNearStart = inRing(fromStart.get(route.to));
      const fromNearBase = inRing(fromBase.get(route.from));
      const toNearBase = inRing(fromBase.get(route.to));
      // One end is the pad 1-3 steps from the neutral city, the other is the
      // landing 1-3 steps from the faction capital; direction does not matter.
      const outbound = fromNearStart && toNearBase;
      const inbound = fromNearBase && toNearStart;
      if (!outbound && !inbound) {
        errors.push(
          `teleports.${route.id}: нужен конец в 1-3 шагах от нейтрального города и конец в 1-3 шагах от базы ${route.factionId}`,
        );
      } else {
        const landing = outbound ? to : from;
        if (landing && (landing.levelRange[0] !== 3 || landing.levelRange[1] !== 6)) {
          errors.push(
            `teleports.${route.id}: локация прибытия ${landing.id} должна иметь levelRange [3, 6]`,
          );
        }
      }
    }
  }

  const itemById = new Map(data.items.items.map((item) => [item.id, item]));
  if (data.missionStore) {
    for (const offer of data.missionStore.offers) {
      const item = itemById.get(offer.itemId);
      if (!item) {
        errors.push(`missionStore.${offer.id}: неизвестный itemId ${offer.itemId}`);
        continue;
      }
      // v1.51: the enlistment office sells ready supplies, not gear or scrolls.
      if (item.type !== 'consumable' && item.type !== 'ammo') {
        errors.push(`missionStore.${offer.id}: ${offer.itemId} не расходник и не патроны`);
      }
    }
  }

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

  // v1.57: NPC stats derive HP (calcHpMax(end) + hpBonus) and AP; the data
  // roster must carry a consistent hpBonus so old HP readings are preserved.
  for (const mob of data.mobs.mobs) {
    if (mob.hpBonus === undefined) {
      errors.push(`mobs.${mob.id}: нет hpBonus (HP должен выводиться из stats.end)`);
    } else if (mob.hp !== calcHpMax(mob.stats.end) + mob.hpBonus) {
      errors.push(
        `mobs.${mob.id}: hp ${mob.hp} != calcHpMax(${mob.stats.end}) + hpBonus ${mob.hpBonus}`,
      );
    }
  }

  // 2a. v0.6 armor sets: five armor pieces, one per slot, and the reverse link
  // from every set item back to its set.
  const setIds = new Set((data.armorSets?.sets ?? []).map((set) => set.id));
  const setProfessionIds = new Set(
    data.professions.professions.map((profession) => profession.id),
  );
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
      if (set.faction) {
        if (!FACTION_IDS.includes(set.faction)) {
          errors.push(`armorSets.${set.id}: неизвестная фракция ${set.faction}`);
        } else if (!(item.tags ?? []).includes(`faction:${set.faction}`)) {
          errors.push(`armorSets.${set.id}: у ${itemId} нет тега faction:${set.faction}`);
        }
      }
      if (set.profession !== undefined) {
        if (!setProfessionIds.has(set.profession)) {
          errors.push(`armorSets.${set.id}: неизвестная профессия ${set.profession}`);
        }
        if (item.requirements.profession !== set.profession) {
          errors.push(
            `armorSets.${set.id}: у ${itemId} profession=${item.requirements.profession ?? '(none)'} != ${set.profession}`,
          );
        }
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
  for (const sector of data.sectors?.sectors ?? []) {
    requiredKeys.add(sector.nameKey);
  }
  for (const loc of data.world.locations) {
    requiredKeys.add(loc.nameKey);
    requiredKeys.add(loc.descriptionKey);
    loc.ambientKeys.forEach((k) => {
      requiredKeys.add(k);
    });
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
    npc.dialogueKeys.forEach((k) => {
      requiredKeys.add(k);
    });
    npc.rumorKeys.forEach((k) => {
      requiredKeys.add(k);
    });
  }
  for (const faction of ALL_FACTIONS) {
    requiredKeys.add(faction.nameKey);
  }
  for (const rank of data.professionRanks.ranks) {
    requiredKeys.add(rank.titleKey);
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
  // v1.05: telegraphed mob abilities also carry localised names/descriptions.
  for (const mob of data.mobs.mobs) {
    for (const ability of mob.abilities) {
      requiredKeys.add(ability.nameKey);
      if (ability.descriptionKey) requiredKeys.add(ability.descriptionKey);
    }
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
  for (const blockade of data.blockades?.blockades ?? []) {
    requiredKeys.add(blockade.nameKey);
    requiredKeys.add(blockade.descriptionKey);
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
  for (const modifier of data.expeditions?.modifiers ?? []) {
    requiredKeys.add(modifier.nameKey);
    requiredKeys.add(modifier.descriptionKey);
  }
  for (const template of data.interludes?.interludes ?? []) {
    requiredKeys.add(template.titleKey);
    requiredKeys.add(template.bodyKey);
    for (const choice of template.choices) {
      requiredKeys.add(choice.labelKey);
      requiredKeys.add(choice.hintKey);
      requiredKeys.add(`interlude.${template.id}.${choice.id}.result`);
    }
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
  for (const achievement of data.achievements?.achievements ?? []) {
    requiredKeys.add(achievement.nameKey);
    requiredKeys.add(achievement.descKey);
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

  // 5. Level table covers 1..max without gaps; mob levels may exceed the
  // player cap (endgame mobs up to 25) but not the hard content limit.
  const levelsPresent = new Set(data.levelTable.levels.map((l) => l.level));
  const maxPlayerLevel = Math.max(...data.levelTable.levels.map((l) => l.level));
  for (let lvl = 1; lvl <= maxPlayerLevel; lvl++) {
    if (!levelsPresent.has(lvl)) {
      errors.push(`level_table: нет строки для уровня ${lvl}`);
    }
  }
  for (const mob of data.mobs.mobs) {
    if (mob.level > 25) {
      console.warn(`⚠️  mobs.${mob.id}: level ${mob.level} выше 25 — вне контент-лимита`);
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
      const stockItem = itemById.get(entry.itemId);
      if (!stockItem) {
        errors.push(`shops.${shop.id}.stock: неизвестный itemId ${entry.itemId}`);
        continue;
      }
      // v1.51 trade basis: the NPC counter sells basic resources/ingredients
      // only; crafted gear, medicine and ammo reach the shelf as lots from
      // players and simulated producers/miners.
      const tags = stockItem.tags ?? [];
      const basicSupplyIds = new Set([
        'chemicals', 'electronics', 'energy_cell', 'rare_crystal',
      ]);
      if (
        !tags.includes('resource') &&
        !tags.includes('ingredient') &&
        !basicSupplyIds.has(entry.itemId)
      ) {
        errors.push(`shops.${shop.id}.stock: ${entry.itemId} не базовый ресурс`);
      }
    }
  }
  for (const npc of data.npcs.npcs) {
    const location = locById.get(npc.locationId);
    if (!location) {
      errors.push(`npcs.${npc.id}: неизвестная locationId ${npc.locationId}`);
    } else if (!location.npcIds.includes(npc.id)) {
      errors.push(`npcs.${npc.id}: location.${location.id}.npcIds не содержит NPC`);
    }
    if (npc.guildId && !GUILD_IDS.includes(npc.guildId)) {
      errors.push(`npcs.${npc.id}: неизвестный guildId ${npc.guildId}`);
    }
  }

  // 7. v0.2-C1a: quests reference NPCs, items and objective targets.
  // v0.2-C1c: previousQuests must point at quests that exist.
  const questById = new Map(data.quests.quests.map((quest) => [quest.id, quest]));
  const questRefs: QuestTargetRefs = {
    mobIds: new Set([...mobIds, ...PATROL_MOB_IDS]),
    itemIds,
    locationIds: new Set(locById.keys()),
    npcIds,
    factionIds: new Set(FACTION_IDS),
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
    // v0.26: recipes granted on accept / turn-in and by the chosen option.
    const recipeSet = new Set(data.recipes.recipes.map((recipe) => recipe.id));
    for (const recipeId of quest.startRecipes) {
      if (!recipeSet.has(recipeId)) {
        errors.push(`quests.${quest.id}: неизвестный startRecipe ${recipeId}`);
      }
    }
    for (const recipeId of quest.rewards.recipes) {
      if (!recipeSet.has(recipeId)) {
        errors.push(`quests.${quest.id}.rewards: неизвестный recipe ${recipeId}`);
      }
    }
    if (quest.choice) {
      const firstFetch = quest.objectives.find((objective) => objective.type === 'fetch');
      for (const option of quest.choice.options) {
        for (const recipeId of option.recipeIds) {
          if (!recipeSet.has(recipeId)) {
            errors.push(
              `quests.${quest.id}.choice.${option.id}: неизвестный recipe ${recipeId}`,
            );
          }
        }
        if (option.objectiveTargetId) {
          if (!firstFetch) {
            errors.push(
              `quests.${quest.id}.choice.${option.id}: objectiveTargetId без fetch-цели`,
            );
          } else if (!targetsForType(firstFetch.type, questRefs).has(option.objectiveTargetId)) {
            errors.push(
              `quests.${quest.id}.choice.${option.id}: неизвестный objectiveTargetId ${option.objectiveTargetId}`,
            );
          }
        }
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

  // 8a. v0.6: activity template mobs must exist. v0.21: allies are code-level
  // patrol definitions and are validated against PATROL_MOB_IDS instead.
  const allyMobIds = new Set(PATROL_MOB_IDS);
  for (const template of data.activities?.templates ?? []) {
    for (const mobId of template.mobIds) {
      if (!mobIds.has(mobId)) {
        errors.push(`activities.${template.id}: неизвестный mobId ${mobId}`);
      }
    }
    for (const mobId of template.allyMobIds) {
      if (!allyMobIds.has(mobId)) {
        errors.push(`activities.${template.id}: неизвестный allyMobId ${mobId}`);
      }
    }
  }

  // 8b. v0.6: mission offices are cities, the battlefield/mobs/items exist and
  // the reward faction is one of the four known factions.
  const factionIds = new Set(FACTION_IDS);
  for (const mission of data.missions?.missions ?? []) {
    const office = locById.get(mission.officeLocationId);
    if (!office || (office.type !== 'city' && !office.missionOffice)) {
      errors.push(`missions.${mission.id}: officeLocationId ${mission.officeLocationId} не город`);
    }
    const battlefield = locById.get(mission.battleLocationId);
    if (!battlefield) {
      errors.push(`missions.${mission.id}: неизвестная battleLocationId ${mission.battleLocationId}`);
    } else if (battlefield.type === 'city') {
      errors.push(`missions.${mission.id}: battleLocationId ${mission.battleLocationId} не должен быть городом`);
    } else {
      // v0.66: the operation is a 1-2 hop trip from the office, not a march
      // across the whole map. The distance also keeps the briefing honest:
      // "we drop you nearby" must not mean four roads away.
      const hops = locationDistances(data.world, mission.officeLocationId).get(
        mission.battleLocationId,
      );
      if (hops === undefined || hops < 1 || hops > 2) {
        errors.push(
          `missions.${mission.id}: battleLocationId ${mission.battleLocationId} в ${hops ?? '?'} прыжках от ${mission.officeLocationId}, нужно 1-2`,
        );
      }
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

  // 8c. v0.61: interlude mobs/items/factions/sectors and the choice i18n keys.
  const sectorIds = new Set(
    (data.sectors?.sectors ?? []).map((sector) => sector.id),
  );
  const isFactionRef = (ref: string): boolean =>
    ref === 'controller' || ref === 'own';
  for (const template of data.interludes?.interludes ?? []) {
    for (const sectorId of template.conditions.sectors) {
      if (!sectorIds.has(sectorId)) {
        errors.push(`interlude.${template.id}: неизвестный sector ${sectorId}`);
      }
    }
    const refs = [
      template.conditions.minReputation?.faction,
      ...template.choices.flatMap((choice) => [
        choice.requires.reputation?.faction,
        choice.effects.reputation?.faction,
        choice.effects.battle?.patrolFaction,
      ]),
    ];
    for (const ref of refs) {
      if (ref && !isFactionRef(ref) && !factionIds.has(ref)) {
        errors.push(`interlude.${template.id}: неизвестная фракция ${ref}`);
      }
    }
    for (const choice of template.choices) {
      const itemRefs = [
        choice.requires.itemId,
        choice.effects.consumeItem,
        ...choice.effects.items.map((entry) => entry.itemId),
      ];
      for (const itemId of itemRefs) {
        if (itemId && !itemIds.has(itemId)) {
          errors.push(`interlude.${template.id}: неизвестный itemId ${itemId}`);
        }
      }
      for (const mobId of choice.effects.battle?.mobIds ?? []) {
        if (!mobIds.has(mobId) && !allyMobIds.has(mobId)) {
          errors.push(`interlude.${template.id}: неизвестный mobId ${mobId}`);
        }
      }
      if (choice.effects.startQuest && !questById.has(choice.effects.startQuest)) {
        errors.push(
          `interlude.${template.id}: неизвестный startQuest ${choice.effects.startQuest}`,
        );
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
  const professionIdsForItems = new Set(
    (data.professions?.professions ?? []).map((profession) => profession.id),
  );
  for (const item of data.items.items) {
    const required = item.requirements?.profession;
    if (required !== undefined && !professionIdsForItems.has(required)) {
      errors.push(`items.${item.id}: неизвестная requirements.profession ${required}`);
    }
  }
  // 10b. v0.42: profession set items and their set entry must agree.
  const recipeIds = new Set(data.recipes.recipes.map((recipe) => recipe.id));
  for (const item of data.items.items) {
    if (item.type === 'recipe' && !recipeIds.has(item.recipeId)) {
      errors.push(`items.${item.id}: неизвестный recipeId ${item.recipeId}`);
    }
  }
  // v0.26: the workshop training catalog replaces the NPC trainers.
  // v1.51: weapon, armor and backpack recipes are one-use blueprints only;
  // training keeps consumables, ammo, explosives and materials.
  const trainingRecipeById = new Map(
    data.recipes.recipes.map((recipe) => [recipe.id, recipe]),
  );
  for (const offer of data.training?.offers ?? []) {
    const recipe = trainingRecipeById.get(offer.recipeId);
    if (!recipe) {
      errors.push(`training: неизвестный recipeId ${offer.recipeId}`);
      continue;
    }
    const output = itemById.get(recipe.output.itemId);
    if (output && ['weapon', 'armor', 'backpack'].includes(output.type)) {
      errors.push(`training: ${offer.recipeId} выпускает снаряжение; нужен одноразовый чертёж`);
    }
    const scroll = data.items.items.find(
      (item) => item.type === 'recipe' && item.recipeId === offer.recipeId,
    );
    if (scroll && (scroll.tags ?? []).includes('one_shot')) {
      errors.push(`training: ${offer.recipeId} уже продаётся одноразовым чертежом`);
    }
  }

  // v0.32/v1.51: faction blueprints must point at a real scroll, recipe,
  // weapon or armor and faction. Every faction weapon and faction armor item
  // must be sold at its base as a one-use blueprint.
  const blueprintItemById = new Map(data.items.items.map((item) => [item.id, item]));
  const recipeById = new Map(data.recipes.recipes.map((recipe) => [recipe.id, recipe]));
  const factionBlueprintItemIds = new Set<string>();
  const factionBlueprintOutputs = new Set<string>();
  for (const offer of data.factionBlueprints?.offers ?? []) {
    factionBlueprintItemIds.add(offer.itemId);
    const outputId = offer.weaponId ?? offer.armorId ?? '';
    factionBlueprintOutputs.add(outputId);
    if (!FACTION_IDS.includes(offer.factionId)) {
      errors.push(`blueprints.${offer.itemId}: неизвестная фракция ${offer.factionId}`);
    }
    const scroll = blueprintItemById.get(offer.itemId);
    if (!scroll) {
      errors.push(`blueprints.${offer.itemId}: неизвестный предмет`);
    } else {
      if (scroll.type !== 'recipe') {
        errors.push(`blueprints.${offer.itemId}: предмет не type=recipe`);
      }
      const scrollRecipeId = (scroll as { recipeId?: string }).recipeId;
      if (scrollRecipeId !== offer.recipeId) {
        errors.push(`blueprints.${offer.itemId}: recipeId ${scrollRecipeId} != ${offer.recipeId}`);
      }
      if (!(scroll.tags ?? []).includes(`faction:${offer.factionId}`)) {
        errors.push(`blueprints.${offer.itemId}: у чертежа нет тега faction:${offer.factionId}`);
      }
    }
    const recipe = recipeById.get(offer.recipeId);
    if (!recipe) {
      errors.push(`blueprints.${offer.itemId}: неизвестный рецепт ${offer.recipeId}`);
    } else if (recipe.output.itemId !== outputId) {
      errors.push(`blueprints.${offer.itemId}: рецепт собирает ${recipe.output.itemId}`);
    }
    const output = blueprintItemById.get(outputId);
    if (!output) {
      errors.push(`blueprints.${offer.itemId}: неизвестный предмет ${outputId}`);
    } else {
      const expectedType = offer.weaponId ? 'weapon' : 'armor';
      if (output.type !== expectedType) {
        errors.push(`blueprints.${offer.itemId}: ${outputId} не ${expectedType}`);
      }
      const outputLevel = (output as { level?: number }).level;
      if (outputLevel !== offer.tier) {
        errors.push(`blueprints.${offer.itemId}: тир ${offer.tier} != ${outputLevel}`);
      }
      if (!(output.tags ?? []).includes(`faction:${offer.factionId}`)) {
        errors.push(`blueprints.${offer.itemId}: ${outputId} не фракции ${offer.factionId}`);
      }
    }
  }
  if (data.factionBlueprints) {
    for (const item of data.items.items) {
      if (item.type !== 'weapon' && item.type !== 'armor') continue;
      const factionTag = (item.tags ?? []).find((tag) => tag.startsWith('faction:'));
      if (!factionTag) continue;
      const factionId = factionTag.slice('faction:'.length);
      if (!FACTION_IDS.includes(factionId)) {
        errors.push(`items.${item.id}: неизвестная фракция ${factionId}`);
        continue;
      }
      if (!factionBlueprintOutputs.has(item.id)) {
        errors.push(`factionBlueprints: ${item.id} не покрыт чертежом фракции ${factionId}`);
      }
    }
  }

  // v0.98: Integral lab blueprints cover every energy/plasma/Gauss weapon and
  // keep those weapons out of shops, training and the office rotation.
  const labOffers = data.labBlueprints?.offers ?? [];
  const labWeaponIds = new Set<string>();
  const labScrollIds = new Set<string>();
  for (const offer of labOffers) {
    labWeaponIds.add(offer.weaponId);
    labScrollIds.add(offer.itemId);
    if (!GUILD_IDS.includes(offer.guildId)) {
      errors.push(`labBlueprints.${offer.itemId}: неизвестный кружок ${offer.guildId}`);
    }
    const scroll = blueprintItemById.get(offer.itemId);
    if (!scroll) {
      errors.push(`labBlueprints.${offer.itemId}: неизвестный предмет`);
    } else {
      if (scroll.type !== 'recipe') {
        errors.push(`labBlueprints.${offer.itemId}: предмет не type=recipe`);
      }
      const scrollRecipeId = (scroll as { recipeId?: string }).recipeId;
      if (scrollRecipeId !== offer.recipeId) {
        errors.push(`labBlueprints.${offer.itemId}: recipeId ${scrollRecipeId} != ${offer.recipeId}`);
      }
      if (!(scroll.tags ?? []).includes('lab')) {
        errors.push(`labBlueprints.${offer.itemId}: у чертежа нет тега lab`);
      }
    }
    const recipe = recipeById.get(offer.recipeId);
    if (!recipe) {
      errors.push(`labBlueprints.${offer.itemId}: неизвестный рецепт ${offer.recipeId}`);
    } else if (recipe.output.itemId !== offer.weaponId) {
      errors.push(`labBlueprints.${offer.itemId}: рецепт собирает ${recipe.output.itemId}`);
    }
    const weapon = blueprintItemById.get(offer.weaponId);
    if (!weapon) {
      errors.push(`labBlueprints.${offer.itemId}: неизвестное оружие ${offer.weaponId}`);
    } else {
      if (weapon.type !== 'weapon') {
        errors.push(`labBlueprints.${offer.itemId}: ${offer.weaponId} не оружие`);
      }
      const weaponLevel = (weapon as { level?: number }).level;
      if (weaponLevel !== offer.tier) {
        errors.push(`labBlueprints.${offer.itemId}: тир ${offer.tier} != ${weaponLevel}`);
      }
      const category = (weapon as { weaponCategory?: string }).weaponCategory;
      if (category !== 'energy' && !(weapon.tags ?? []).includes('gauss')) {
        errors.push(`labBlueprints.${offer.itemId}: ${offer.weaponId} не энергетика/гаусс`);
      }
      const isGauss = (weapon.tags ?? []).includes('gauss');
      if (isGauss && offer.series !== 'gauss') {
        errors.push(`labBlueprints.${offer.itemId}: series должен быть gauss`);
      }
      if (category === 'energy' && offer.series === 'gauss') {
        errors.push(`labBlueprints.${offer.itemId}: energy не может быть series=gauss`);
      }
    }
    if (data.training?.offers.some((entry) => entry.recipeId === offer.recipeId)) {
      errors.push(`labBlueprints.${offer.itemId}: рецепт не должен продаваться в обучении`);
    }
  }
  if (data.labBlueprints) {
    for (const item of data.items.items) {
      if (item.type !== 'weapon') continue;
      const isLabFamily =
        (item as { weaponCategory?: string }).weaponCategory === 'energy' ||
        (item.tags ?? []).includes('gauss');
      if (isLabFamily && !labWeaponIds.has(item.id)) {
        errors.push(`labBlueprints: оружие ${item.id} не покрыто лабораторией`);
      }
    }
    for (const shop of data.shops.shops) {
      for (const entry of shop.stock) {
        if (labWeaponIds.has(entry.itemId)) {
          errors.push(`labBlueprints: ${entry.itemId} не должен продаваться в магазине ${shop.id}`);
        }
      }
    }
  }

  // v1.51: city library blueprints cover every non-faction, non-lab weapon
  // and armor with character gate 1-6; scroll ownership is exclusive between
  // library, faction and lab catalogs.
  const libraryOffers = data.libraryBlueprints?.offers ?? [];
  const libraryItemIds = new Set<string>();
  const libraryOutputs = new Set<string>();
  for (const offer of libraryOffers) {
    libraryItemIds.add(offer.itemId);
    libraryOutputs.add(offer.outputId);
    const scroll = blueprintItemById.get(offer.itemId);
    if (!scroll) {
      errors.push(`libraryBlueprints.${offer.itemId}: неизвестный предмет`);
    } else {
      if (scroll.type !== 'recipe') {
        errors.push(`libraryBlueprints.${offer.itemId}: предмет не type=recipe`);
      }
      if ((scroll as { recipeId?: string }).recipeId !== offer.recipeId) {
        errors.push(`libraryBlueprints.${offer.itemId}: recipeId не совпадает`);
      }
      if (!(scroll.tags ?? []).includes('library')) {
        errors.push(`libraryBlueprints.${offer.itemId}: у чертежа нет тега library`);
      }
    }
    const recipe = recipeById.get(offer.recipeId);
    if (!recipe) {
      errors.push(`libraryBlueprints.${offer.itemId}: неизвестный рецепт ${offer.recipeId}`);
    } else if (recipe.output.itemId !== offer.outputId) {
      errors.push(`libraryBlueprints.${offer.itemId}: рецепт собирает ${recipe.output.itemId}`);
    }
    const output = blueprintItemById.get(offer.outputId);
    if (!output) {
      errors.push(`libraryBlueprints.${offer.itemId}: неизвестный предмет ${offer.outputId}`);
    } else {
      if (output.type !== 'weapon' && output.type !== 'armor') {
        errors.push(`libraryBlueprints.${offer.itemId}: ${offer.outputId} не оружие и не броня`);
      }
      if (offer.tier !== (output as { level?: number }).level) {
        errors.push(`libraryBlueprints.${offer.itemId}: тир ${offer.tier} != ${(output as { level?: number }).level}`);
      }
      if ((output.requirements?.level ?? 1) > 6) {
        errors.push(`libraryBlueprints.${offer.itemId}: гейт ${offer.outputId} выше 6`);
      }
      if ((output.tags ?? []).some((tag) => tag.startsWith('faction:'))) {
        errors.push(`libraryBlueprints.${offer.itemId}: фракционный предмет ${offer.outputId}`);
      }
      if ((output as { weaponCategory?: string }).weaponCategory === 'energy' || (output.tags ?? []).includes('gauss')) {
        errors.push(`libraryBlueprints.${offer.itemId}: лабораторное оружие ${offer.outputId}`);
      }
    }
    if (factionBlueprintItemIds.has(offer.itemId) || labScrollIds.has(offer.itemId)) {
      errors.push(`libraryBlueprints.${offer.itemId}: чертёж уже продаётся другой организацией`);
    }
  }
  if (data.libraryBlueprints) {
    for (const item of data.items.items) {
      if (item.type !== 'weapon' && item.type !== 'armor') continue;
      if ((item.tags ?? []).some((tag) => tag.startsWith('faction:'))) continue;
      if (item.type === 'weapon' && (item.weaponCategory === 'energy' || (item.tags ?? []).includes('gauss'))) continue;
      if ((item.requirements?.level ?? 1) > 6) continue;
      if (!libraryOutputs.has(item.id)) {
        errors.push(`libraryBlueprints: предмет ${item.id} (гейт ${item.requirements?.level ?? 1}) не покрыт библиотекой`);
      }
    }
    for (const item of data.items.items) {
      if (item.type !== 'recipe') continue;
      const tags = item.tags ?? [];
      if (tags.includes('library') && (tags.includes('lab') || tags.some((tag) => tag.startsWith('faction:')))) {
        errors.push(`items.${item.id}: чертёж не может принадлежать двум организациям`);
      }
    }
    for (const offer of data.factionBlueprints?.offers ?? []) {
      if (labScrollIds.has(offer.itemId)) {
        errors.push(`factionBlueprints.${offer.itemId}: чертёж уже принадлежит лаборатории`);
      }
    }
  }

  // 11. v0.6-LAN3: contracts and world events reference existing data.
  // v0.6 Spec-15: profession, guild, board and patrol-target invariants.
  const allFactionIds = new Set(ALL_FACTIONS.map((faction) => faction.id));
  const knownKillTargets = new Set([...mobIds, ...PATROL_MOB_IDS]);
  for (const contract of data.contracts?.contracts ?? []) {
    const location = locById.get(contract.locationId);
    if (!location) {
      errors.push(`contracts.${contract.id}: unknown locationId ${contract.locationId}`);
    } else if (!location.contractBoard) {
      errors.push(`contracts.${contract.id}: location ${location.id} has no contract board`);
    }
    if (contract.destinationId) {
      const destination = locById.get(contract.destinationId);
      if (!destination) {
        errors.push(`contracts.${contract.id}: unknown destinationId ${contract.destinationId}`);
      } else if (!destination.contractBoard) {
        errors.push(
          `contracts.${contract.id}: destination ${destination.id} has no contract board`,
        );
      } else if (contract.factionId) {
        const employer = ALL_FACTIONS.find(
          (entry): entry is TerritorialFactionDef =>
            entry.id === contract.factionId && entry.kind === 'territorial',
        );
        const controller = destination.controllingFaction
          ? ALL_FACTIONS.find(
              (entry): entry is TerritorialFactionDef =>
                entry.id === destination.controllingFaction && entry.kind === 'territorial',
            )
          : undefined;
        if (
          employer &&
          controller &&
          employer.id !== controller.id &&
          employer.allyId !== controller.id &&
          controller.allyId !== employer.id
        ) {
          errors.push(
            `contracts.${contract.id}: faction ${employer.id} delivers to hostile city ${destination.id} (${controller.id})`,
          );
        }
      }
    }
    if (contract.kind === 'kill' && !knownKillTargets.has(contract.targetId)) {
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
    for (const rep of [
      ...contract.rewards.reputations,
      ...(contract.rewards.reputation ? [contract.rewards.reputation] : []),
    ]) {
      if (!allFactionIds.has(rep.factionId)) {
        errors.push(
          `contracts.${contract.id}.rewards: unknown reputation faction ${rep.factionId}`,
        );
      }
    }
    if (contract.cargo && !itemIds.has(contract.cargo.itemId)) {
      errors.push(`contracts.${contract.id}.cargo: unknown itemId ${contract.cargo.itemId}`);
    }
    if (contract.factionId && !allFactionIds.has(contract.factionId)) {
      errors.push(`contracts.${contract.id}: unknown factionId ${contract.factionId}`);
    }
    if (
      contract.professionId &&
      !data.professions.professions.some((p) => p.id === contract.professionId)
    ) {
      errors.push(`contracts.${contract.id}: unknown professionId ${contract.professionId}`);
    }
    if (contract.repairFactionId && !FACTION_IDS.includes(contract.repairFactionId)) {
      errors.push(
        `contracts.${contract.id}: unknown repairFactionId ${contract.repairFactionId}`,
      );
    }
    if (
      contract.forcedEncounterFactionId &&
      !FACTION_IDS.includes(contract.forcedEncounterFactionId)
    ) {
      errors.push(
        `contracts.${contract.id}: unknown forcedEncounterFactionId ${contract.forcedEncounterFactionId}`,
      );
    }
  }

  // 11a. v0.6 Spec-15: free cities and faction bases agree with the faction
  // table, and a faction shop exposes its starter gun from its own armory.
  for (const location of data.world.locations) {
    if (location.freeCity && location.controllingFaction) {
      errors.push(`world.${location.id}: free city cannot have controllingFaction`);
    }
    if (location.factionBase) {
      const faction = ALL_FACTIONS.find((entry) => entry.id === location.factionBase);
      if (!faction) {
        errors.push(`world.${location.id}: unknown factionBase ${location.factionBase}`);
      } else if (location.controllingFaction && location.controllingFaction !== faction.id) {
        errors.push(`world.${location.id}: factionBase/controllingFaction mismatch`);
      }
    }
  }
  const itemByIdForShop = new Map(data.items.items.map((item) => [item.id, item]));
  const factionShopOwner: Record<string, string | null> = {
    soviet_base_shop: 'soviet',
    pepel_shop: 'usa',
    rusty_key_shop: 'europe',
    caravan_shop: 'china',
    zarya_shop: null,
  };
  for (const shop of data.shops.shops) {
    if (!(shop.id in factionShopOwner)) continue;
    const owner = factionShopOwner[shop.id];
    for (const entry of shop.stock) {
      const item = itemByIdForShop.get(entry.itemId);
      if (!item || (item.type !== 'weapon' && item.type !== 'throwable')) continue;
      const tag = (item.tags ?? []).find((value) => value.startsWith('faction:'));
      if (!tag) continue;
      const faction = tag.slice('faction:'.length);
      if (owner === null) {
        errors.push(`shops.${shop.id}: фракционное оружие ${entry.itemId} в нейтральном магазине`);
      } else if (faction !== owner) {
        errors.push(`shops.${shop.id}: оружие ${entry.itemId} принадлежит ${faction}, а не ${owner}`);
      }
    }
  }
  for (const shop of data.shops.shops) {
    if (!shop.starterWeaponId) continue;
    const starter = itemByIdForShop.get(shop.starterWeaponId);
    if (!starter) {
      errors.push(`shops.${shop.id}: unknown starterWeaponId ${shop.starterWeaponId}`);
    } else if (starter.type !== 'weapon') {
      errors.push(`shops.${shop.id}: starterWeaponId ${shop.starterWeaponId} is not a weapon`);
    }
    if (!shop.stock.some((entry) => entry.itemId === shop.starterWeaponId)) {
      errors.push(`shops.${shop.id}: starterWeaponId missing from stock`);
    }
  }

  // 11b. v0.6 Spec-15: one master per profession, guild contacts point at
  // their guild and every guild contact exists.
  const masters = new Map<string, string>();
  for (const npc of data.npcs.npcs) {
    if (!npc.professionId) continue;
    if (!professionIds.has(npc.professionId)) {
      errors.push(`npcs.${npc.id}: unknown professionId ${npc.professionId}`);
    }
    const previous = masters.get(npc.professionId);
    if (previous) {
      errors.push(`npcs.${npc.id}: второй мастер профессии ${npc.professionId} (${previous})`);
    }
    masters.set(npc.professionId, npc.id);
  }
  for (const guild of ALL_FACTIONS.filter((entry) => entry.kind === 'guild')) {
    const contact = data.npcs.npcs.find((npc) => npc.id === guild.contactNpcId);
    if (!contact) {
      errors.push(`guild.${guild.id}: unknown contactNpcId ${guild.contactNpcId}`);
    } else if (contact.guildId !== guild.id) {
      errors.push(`guild.${guild.id}: контакт ${contact.id} не имеет guildId`);
    }
  }

  if (errors.length > 0) {
    throw new Error(
      `Ошибки валидации данных (${errors.length}):\n${errors.join('\n')}`,
    );
  }
}
