import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import path from 'node:path';
import { loadGameData, loadServerConfig, type GameData } from './schemas/loader';
import { fastifyOptions } from './http-options';
import { openDb } from './db';
import { loadI18n, setI18n, getDictionary, getLangs, type Lang } from './i18n';
import { characterRoutes } from './api/character';
import { worldRoutes } from './api/world';
import { inventoryRoutes } from './api/inventory';
import { bankRoutes } from './api/bank';
import { contractRoutes } from './api/contracts';
import { battleRoutes } from './api/battle';
import { shopRoutes } from './api/shop';
import { factionRoutes } from './api/faction';
import { labRoutes } from './api/lab';
import { chatRoutes } from './api/chat';
import { libraryRoutes } from './api/library';
import { parentalControlRoutes } from './api/parental-control';
import { installParentalControlGuard } from './game/parental-control/guard';
import { actorRoutes } from './api/actor';
import { agentRoutes } from './api/agents';
import { garrisonRoutes } from './api/garrison';
import { npcRoutes } from './api/npc';
import { perkRoutes } from './api/perks';
import { professionRoutes } from './api/profession';
import { skillRoutes } from './api/skills';
import { questRoutes } from './api/quest';
import { dungeonRoutes } from './api/dungeon';
import { feedRoutes } from './api/feed';
import { activityRoutes } from './api/activities';
import { interludeRoutes } from './api/interludes';
import { expeditionRoutes } from './api/expeditions';
import { poiRoutes } from './api/poi';
import { missionRoutes } from './api/missions';
import { teleportRoutes } from './api/teleports';
import { caravanRoutes } from './api/caravans';
import { craftRoutes } from './api/craft';
import { abilityRoutes } from './api/abilities';
import { cityRoutes } from './api/city';
import { leaderboardRoutes } from './api/leaderboard';
import { achievementsRoutes } from './api/achievements';
import { lobbyRoutes } from './api/lobby';
import { tradeRoutes } from './api/trade';
import { authRoutes, installCharacterContext } from './api/auth';
import { charactersRoutes } from './api/characters';
import { battleWebsocketPlugin } from './ws/battle';
import { playerWebsocketPlugin } from './ws/player';
import { lobbyWebsocketPlugin } from './ws/lobby';
import { testingApiAllowed, testingRoutes } from './api/testing';
import { cleanupWorldState } from './db/world-repo';
import { backfillStarterKit } from './game/entities/character';
import { seedTestCharacters } from './scripts/seed-test-character';
import { seedPreviewCharacter } from './scripts/seed-preview-character';
import { countAccounts } from './auth/accounts';
import { isLoopbackHost } from './auth/locality';
import { startAdminConsole } from './admin/console';
import { installActionRateLimit } from './auth/action-rate-limit';
import { migrateLegacyMeleeUpgrades } from './game/items/migrate-upgrades';
import { migrateDuplicateStacks, splitUniqueStacks } from './game/items/migrate-stacks';

const VERSION = '0.1.0';
const serverConfig = loadServerConfig(path.resolve('data'));
const PORT = Number(process.env.PORT ?? serverConfig.server.port);
const HOST = process.env.HOST ?? serverConfig.server.host;

declare module 'fastify' {
  interface FastifyInstance {
    gameData: GameData;
    db: ReturnType<typeof openDb>;
    serverConfig: typeof serverConfig;
  }
}

// v0.52: trustProxy must be on when a reverse proxy sits in front of the game,
// otherwise every request looks like it came from the proxy and the login
// rate-limit puts all players into one bucket.
const app = Fastify(fastifyOptions(serverConfig));

// v0.4: every route body runs with the request's character in
// AsyncLocalStorage, so repositories can stay id-free. The auth hook fills in
// `req.characterId` before the wrapper runs.
installCharacterContext(app);
installActionRateLimit(app);
installParentalControlGuard(app);

let data: GameData;
try {
  data = loadGameData(path.resolve('data'), serverConfig);
  app.decorate('gameData', data);
  app.log.info(`Данные загружены: ${data.world.locations.length} локаций, ${data.items.items.length} предметов, ${data.mobs.mobs.length} мобов`);
} catch (err) {
  app.log.error('❌ Ошибка загрузки данных — сервер не стартует');
  app.log.error(err);
  process.exit(1);
}

const dicts = loadI18n(path.resolve('data'));
setI18n(dicts);

const dbPath = process.env.GAME_DB ? path.resolve(process.env.GAME_DB) : path.resolve('game.db');
const db = openDb(dbPath);
const migratedMeleeUpgrades = migrateLegacyMeleeUpgrades(db, data.items.items);
if (migratedMeleeUpgrades > 0) {
  app.log.info(`База данных: ${migratedMeleeUpgrades} улучшений ближнего оружия переведены в урон`);
}
const mergedStacks = migrateDuplicateStacks(db, data.items.items);
if (mergedStacks > 0) {
  app.log.info(`База данных: ${mergedStacks} дублирующихся стопок объединены`);
}
const splitUnique = splitUniqueStacks(db, data.items.items);
if (splitUnique > 0) {
  app.log.info(`База данных: ${splitUnique} составных стопок снаряжения разделены на отдельные предметы`);
}
app.decorate('db', db);
app.decorate('serverConfig', serverConfig);
app.log.info(`База данных открыта: ${process.env.GAME_DB ?? 'game.db'} (WAL, busy_timeout=5000)`);
const removed = cleanupWorldState(db, data.world);
if (removed > 0) {
  app.log.info(`world_state: удалено ${removed} строк на удалённых локаций`);
}
if (backfillStarterKit(db, data.items.items)) {
  app.log.info('Инвентарь: выдан стартовый набор (backfill)');
}
if (process.env.SEED_TEST_CHARACTERS === '1') {
  const seeded = seedTestCharacters(db, data);
  const created = seeded.characters.filter((character) => character.created);
  app.log.info(
    `Тестовые персонажи: ${seeded.characters.map((c) => c.name).join(', ')} ` +
      `(${seeded.login} / ${seeded.password}); создано: ${created.length}`,
  );
  // Human preview of late-game gear: level 22, all items, RPG-32 equipped.
  seedPreviewCharacter(db, data);
  app.log.info('Превью-персонаж: Тест-Гранатомёты (preview / preview123)');
}

app.get('/health', async () => ({
  ok: true,
  version: VERSION,
  locations: data.world.locations.length,
  items: data.items.items.length,
  mobs: data.mobs.mobs.length,
  langs: getLangs(),
  config: {
    version: data.serverConfig.version,
    maxMobs: data.serverConfig.load.maxMobs,
    arenaCooldownSeconds: data.serverConfig.load.arenaCooldownSeconds,
    encounterChanceMultiplier: data.battleConfig.spawn.encounterChanceMultiplier,
  },
}));

app.get<{ Params: { lang: string } }>('/api/i18n/:lang', async (req, reply) => {
  const lang = req.params.lang;
  if (!getLangs().includes(lang as Lang)) {
    return reply.status(404).send({ error: 'unknown lang' });
  }
  return getDictionary(lang as Lang);
});

await app.register(authRoutes);
await app.register(charactersRoutes);
await app.register(characterRoutes);
await app.register(worldRoutes);
await app.register(inventoryRoutes);
await app.register(bankRoutes);
await app.register(contractRoutes);
await app.register(battleRoutes);
await app.register(shopRoutes);
await app.register(cityRoutes);
await app.register(factionRoutes);
await app.register(labRoutes);
await app.register(chatRoutes);
await app.register(libraryRoutes);
await app.register(parentalControlRoutes);
await app.register(leaderboardRoutes);
await app.register(achievementsRoutes);
await app.register(actorRoutes);
await app.register(agentRoutes);
await app.register(garrisonRoutes);
await app.register(npcRoutes);
await app.register(perkRoutes);
await app.register(professionRoutes);
await app.register(skillRoutes);
await app.register(questRoutes);
await app.register(dungeonRoutes);
await app.register(feedRoutes);
await app.register(activityRoutes);
await app.register(interludeRoutes);
await app.register(expeditionRoutes);
await app.register(poiRoutes);
await app.register(missionRoutes);
await app.register(teleportRoutes);
await app.register(caravanRoutes);
await app.register(craftRoutes);
await app.register(abilityRoutes);
await app.register(lobbyRoutes);
await app.register(tradeRoutes);
await app.register(lobbyWebsocketPlugin);
await app.register(battleWebsocketPlugin);
await app.register(playerWebsocketPlugin);

// Test-only control routes. They are absent unless explicitly enabled, so a
// normal launch never exposes teleport/arbitrary-battle helpers.
if (process.env.MCP_TEST_API === '1') {
  if (testingApiAllowed(HOST)) {
    await app.register(testingRoutes);
    app.log.warn('MCP test API enabled: /api/testing/*');
  } else {
    app.log.error(
      'MCP_TEST_API=1 ignored on non-loopback host; set MCP_TEST_API_ALLOW_REMOTE=1 to override',
    );
  }
}

await app.register(fastifyStatic, {
  root: path.resolve('client'),
  // no-cache: always revalidate against the ETag (304 when unchanged), so a
  // plain navigation picks up client edits without Ctrl+Shift+R. max-age=0
  // alone is not enough — Firefox serves such resources from its memory
  // cache without revalidating on normal navigations.
  setHeaders: (res) => {
    res.header('Cache-Control', 'no-cache');
  },
});

if (!isLoopbackHost(HOST) && countAccounts(db) === 0) {
  app.log.warn(
    'LAN bind without accounts: game API is localhost-only until the first account is created locally or in the console',
  );
}
await app.listen({ port: PORT, host: HOST });
app.log.info(`Игра доступна на http://${HOST}:${PORT}`);
startAdminConsole({ db, server: app, dbPath });
