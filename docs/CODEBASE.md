# Карта кодовой базы

Краткий навигатор по проекту `time_wastelands` («Пустошь: Ржавый предел»):
где что лежит, как связано и куда идти при типичных изменениях. Это не замена
`AGENTS.md` (там детальные контракты и история решений) и не замена тестам:
исполняемый код и тесты — главный источник истины.

Последняя сверка с деревом: **2026-12-21, v1.57 НПЦ на статах игрока**
(249 тест-файлов, 2207 тестов, 8336 ключей i18n RU/EN).

## Стек и запуск

- **Сервер:** TypeScript, Fastify 5, `better-sqlite3`, WebSocket (`ws`), Zod.
  Точка входа — `server/index.ts`.
- **Клиент:** статические ES-модули без сборщика: `client/index.html` +
  `client/js/main.js`. Типизация — JSDoc + `tsc -p client/tsconfig.json`.
- **БД:** SQLite `game.db` (WAL), схема в `server/db/schema.sql`, миграции
  старых баз — явные `ALTER`/перестройки в `openDb()` (`server/db/index.ts`).
- **Запуск:** `./start-game.sh` (Linux, localhost), `./start-game.sh --lan`
  (LAN, `HOST=0.0.0.0`), `start-game.cmd` / `scripts/start-game.ps1` (Windows).
  Настройки — `data/config/server.conf`, переменные `PORT`/`HOST`/`GAME_DB`.
- **Проверки:** Vitest, Biome (`npm run lint`), `npm run build`,
  `npm run validate-data`, `npm run validate-i18n`.

## Поток данных

```text
client/index.html
  -> client/js/main.js (роутер, состояние, right-rail, история)
     -> client/js/screens/*.js (экраны)
        -> client/js/api.js (REST) / WebSocket (/ws/battle, /ws/lobby, /ws/player)
           -> server/index.ts (Fastify, статика client/, регистрация маршрутов)
              -> server/api/*.ts (REST), server/ws/*.ts (WS)
                 -> installCharacterContext + auth-хук (сессия -> characterId)
                 -> server/game/** (правила, бой, мир, экономика)
                 -> server/db/*-repo.ts + schema.sql (SQLite)
              <- JSON / WS state
```

- `GET /api/i18n/:lang` отдаёт словарь; клиент кеширует его до `setLang()`.
- Боевое состояние живёт на сервере (`battle_sessions`), клиент получает его
  по WS и рисует; награды/HP/XP/лут/патроны после боя применяет
  `server/game/battle/sync.ts`, а не клиент.
- Почти все репозитории работают с активным персонажем через
  `AsyncLocalStorage` (`server/db/context.ts`); вне запроса используется
  старейший персонаж (legacy-режим).

## Структура репозитория

| Путь | Назначение |
| --- | --- |
| `server/` | Fastify-сервер, REST/WS, игровая логика, SQLite, схемы, скрипты |
| `client/` | Статический клиент: HTML, CSS, ES-модули, runtime-ассеты |
| `data/` | Игровой контент JSON, i18n, конфиги `battle.json`/`server.conf` |
| `tests/` | Vitest-тесты сервера и клиента (`jsdom` для DOM) |
| `server/**/__tests__/` | Отдельные тесты рядом с кодом (движок, схемы) |
| `scripts/` | Генераторы/нарезка арта, контентные миграции, `start-game.ps1` |
| `docs/` | Текущее состояние, журнал, планы, эта карта, арт-резерв |
| `art_extraction/` | Промпты, пайплайн и инструменты нарезки арта |
| `specs/` | Старые спецификации (исторические, не канон) |
| `import/` | Оригиналы, данные человеком ассеты (gitignored, не трогать) |
| `AGENTS.md` | Детальные контракты, инварианты, ритуалы, история версий |

## Сервер (`server/`)

### Точка входа и инфраструктура

- `server/index.ts` — загрузка данных/i18n/конфига → открытие БД → миграции →
  регистрация REST и WS → статика `client/` → `listen` → локальная админ-консоль.
- `server/http-options.ts` — опции Fastify (`trustProxy`, `forceCloseConnections`).
- `server/schemas/loader.ts` — загрузка и кросс-валидация всех `data/*.json`;
  схемы отдельных файлов лежат рядом (`items.ts`, `mobs.ts`, `world.ts`,
  `quests.ts`, `battle_config.ts`, `server-config.ts` и т.д.).
- `server/i18n/index.ts` — серверный словарь и список языков.

### API, WebSocket, авторизация

- `server/game/entities/npc-stats.ts` — производные HP/AP НПЦ из статов (v1.57); `server/api/*.ts` — REST по доменам (в v1.51 добавлен `library.ts` — городская библиотека чертежей; `lab.ts` — Институт, `shop.ts` — ресурсный прилавок и лоты):
  - персонаж/аккаунт: `auth.ts`, `characters.ts`, `character.ts`, `inventory.ts`,
    `bank.ts`, `profession.ts`, `perks.ts`, `skills.ts`, `abilities.ts`;
  - мир: `world.ts`, `location` через `world.ts`, `city.ts`, `actor.ts`,
    `agents.ts`, `garrison.ts`, `poi.ts`, `teleports.ts`, `caravans.ts`,
    `faction.ts`, `lab.ts`, `contracts.ts`, `quest.ts`, `missions.ts`, `dungeon.ts`,
    `expeditions.ts`, `activities.ts`, `interludes.ts`, `feed.ts`;
  - бой/экономика: `battle.ts`, `shop.ts`, `craft.ts`, `npc.ts`, `leaderboard.ts`;
  - служебное: `lobby.ts`, `testing.ts` (только при `MCP_TEST_API=1`).
- `server/ws/battle.ts` — комнаты боёв, рассылка `state`/`update`/`end`,
  PvP-таймеры, проверка доступа; `ws/lobby.ts` — LAN-лобби; `ws/player.ts` —
  персональный push (interlude и будущие события).
- `server/auth/` — `accounts.ts` (scrypt, сессии, cookie `tw_sid`, бан,
  регистрация), `locality.ts` (loopback/LAN-ограничения), `rate-limit.ts`,
  `ws-auth.ts`.
- `server/admin/` — локальная консоль (`console.ts`: `stop`, `restart`,
  `account`, `backup`, `wipe`, `restore`) и обслуживание БД (`maintenance.ts`).

### База данных (`server/db/`)

- `schema.sql` — все таблицы; `index.ts` — `openDb()`, WAL, явные миграции
  колонок/таблиц старых сохранений.
- `context.ts` — `runWithCharacter`/`activeCharacterId` (AsyncLocalStorage).
- Репозитории `*-repo.ts`: персонажи, инвентарь, банк, бои, крафт, квесты,
  магазины/лоты/офферы, фракции, стратегия мира, активности, интерлюды,
  экспедиции, статистика игроков (`player-stats-repo.ts`), присутствие,
  портреты, агенты и др.

### Игровая логика (`server/game/`)

- **`battle/`** — боевое ядро и обвязка:
  - `engine.ts` — чистые правила боя (выстрелы, урон, броня, способности,
    ходы, ИИ-действия); `formulas.ts`, `hex.ts`, `los.ts`, `ai.ts`,
    `damage-types.ts`, `influences.ts`;
  - `start.ts` — сборка `BattleState` и участников (`buildPlayerParticipant`);
  - `service.ts` — `processBattleAction`, вражеский ход, таймаут PvP-раунда,
    доступ к бою, синхронизация с БД;
  - `sync.ts` — итоги боя: HP/XP/уровни, лут, ресурсы, патроны, квесты,
    фракции, статистика, миссии/подземелья/экспедиции;
  - `state.ts`, `actions.ts` — Zod-схемы состояния и действий;
  - `pvp-timer.ts`, `stealth.ts`, `mine.ts`, `laser.ts` (линия луча роботов),
    `waves.ts`, `resources.ts`,
    `forage.ts`, `food-loot.ts`, `influences.ts`, `ammo-settlement.ts`,
    `access.ts` — отдельные подсистемы боя.
- **`entities/`** — персонажи и прогресс: `character.ts`, `quest.ts`, `perk.ts`,
  `profession.ts`, `skills.ts`, `ability.ts`, `mission.ts`, `mission-store.ts`,
  `office-blueprints.ts`, `lab-blueprints.ts`, `craft.ts`, `cooking.ts`, `dungeon.ts`, `faction.ts`,
  `faction-front.ts`, `armor-set.ts`, `outlaw.ts`, `regeneration.ts`,
  `radiation.ts`, `psi.ts`, `respec.ts`, `location-actor.ts`, `military.ts` и др.
- **`items/`** — предметы и инвентарь: `condition.ts` (износ/апгрейды),
  `ammo.ts`, `capacity.ts`, `weight.ts`, `stat-bonuses.ts`, `display.ts`,
  `dismantle.ts`, `quality.ts`, `load-status.ts`, `migrate-upgrades.ts`.
- **`economy/`** — `shop.ts` (цены, лоты, закупки, продажа), `vendor.ts`,
  `shop-offers.ts`, `contracts.ts`, `caravans.ts`, `npc.ts`.
- **`world/`** — карта и симуляция мира: `travel.ts`, `spawn.ts`,
  `hostile-city.ts`, `city-prosperity.ts`, `territory.ts`, `strategy.ts`,
  `control.ts`, `events.ts`, `expeditions.ts`, `interludes.ts`,
  `activities.ts`, `agents.ts`, `nearby-roles.ts`, `nearby-trade.ts`,
  `leaderboard.ts`, `mass-fight.ts`, `encounter-modifiers.ts`, `poi.ts`,
  `garrison.ts`, `sectors.ts`, `blockades.ts`, `safe-zone.ts`,
  `mine-boss-tick.ts`.
- **`dungeons/`** — генерация шахт; **`gm/`** — директор GM-событий.

### Скрипты и симулятор

- `server/scripts/` — `sim.ts` (`npm run sim`, 10k боёв), `sim-strategy.ts`,
  `validate-data.ts`, `validate-i18n.ts`, `seed-test-character.ts`,
  `seed-preview-character.ts`.

## Данные и конфигурация (`data/`)

- 31 JSON-файл контента: `world.json`, `items.json`, `mobs.json`,
  `quests.json`, `recipes.json`, `training.json`, `perks.json`, `armor-sets.json`,
  `professions.json`, `abilities.json`, `dungeons.json`, `missions.json`,
  `shops.json`, `npcs.json`, `contracts.json`, `interludes.json`,
  `expeditions.json`, `world-events.json`, `teleports.json`, `sectors.json`,
  `blockades.json`, `faction-blueprints.json`, `lab-blueprints.json`, `military-ranks.json`,
  `mission-store.json`, `gm-events.json`, `activities.json`, `level_table.json`,
  `profession-ranks.json`, `battle_phrases.json`, `mine-catalog.json`.
- `data/config/battle.json` — базовый боевой баланс и правила.
- `data/config/server.conf` — порт/хост/логи, регистрация, лимиты, актёры,
  глубокие partial-override для `balance`/`spawn`; env `PORT`/`HOST` сильнее.
- `data/i18n/ru.json`, `data/i18n/en.json` — одинаковые наборы ключей; новые
  строки добавляются в оба файла.
- Контент валидируется Zod при старте; `validate-data`/`validate-i18n` ловят
  ошибки в CI. Ожидаемые предупреждения `levelRange` не «чинить» без запроса.

## Клиент (`client/`)

### Ядро

- `client/index.html` — оболочка, `#game-nav`, `#screen-root`, right-rail слоты;
  подключает `style.css`, `battle.css`, `ui-textures.css` и `main.js`.
- `client/js/main.js` — роутер и состояние: экраны, история/`popstate`,
  resume-экран, навигация, right-rail, загрузка персонажа, опрос регенерации,
  hotkeys, глобальные кнопки; сюда добавляются новые маршруты/кнопки.
- `client/js/api.js` — все REST-вызовы клиента.
- `client/js/i18n.js`, `audio.js`, `music.js`, `hotkeys.js`, `tooltip.js`,
  `tab-lock.js`, `icons.js`, `item-stats.js`, `portraits.js`,
  `profession-icons.js`, `city-icons.js`, `map-art.js`, `map-biomes.js`,
  `armor-set-lines.js`, `player-events.js`, `lobby-ws.js`,
  `dungeon-catalog.js`, `location-hotspots.js` (городские хотспоты + негородские входы в подземелья v1.07).
- `client/css/` — `style.css` (основной UI), `battle.css` (бой),
  `ui-textures.css` (border-image текстуры панелей/кнопок).

### Экраны (`client/js/screens/`)

- Вход/персонаж: `auth.js`, `character-select.js`, `character-create.js`,
  `character.js`, `inventory.js`, `profession.js`, `perks.js`, `item-filters.js`,
  `portrait-crop.js`.
- Мир/город: `map.js`, `location.js`, `city-panel.js`, `nearby-panel.js`,
  `travel-encounter.js`, `dungeon.js`, `dungeon-result.js`, `missions.js`,
  `shop.js`, `craft.js`, `bank.js`, `contracts.js`, `quests.js`,
  `quest-tracker.js`, `faction.js`, `scenario-activity` через
  `scene-activity.js`, `expeditions.js`, `feed.js`, `leaderboard.js`,
  `lobby.js`, `helper.js`, `interlude.js`, `right-rail.js`, `world-panel.js`,
  `battle-result.js`.
- Бой: `battle-map.js` (основной экран боя: состояние WS, ввод, HUD,
  способности, цели, PvP-таймер, эффекты).
- `client/js/battle/` — `hex-render.js` (SVG-поле, токены, VFX, декали),
  `hex.js` (порт серверной геометрии — держать синхронно с сервером),
  спрайты (`player-sprites`, `mob-sprites`, `boss-sprites`, `robot-sprites`,
  `vfx-sprites`), `backgrounds.js`, `terrain.js`, `weapon-effects.js`,
  `gather-cursor.js`.
- `client/assets/` — только runtime-ассеты (иконки, спрайты, фоны, звук,
  курсоры, UI-арт). Оригиналы и исходники — в `import/`, туда не писать.

## Тесты и проверки

- `tests/` — 247 файлов серверных и клиентских тестов; плюс тесты рядом с
  кодом (`server/game/battle/__tests__/`, `server/schemas/__tests__/`).
  Всего на 2026-12-20: 246 тест-файлов / 2180 тестов.
- Серверные тесты самодостаточны: Fastify на порту 0, SQLite `:memory:`.
- Клиентские DOM-тесты используют `// @vitest-environment jsdom`.
- Основные команды:

```bash
npm run validate-data
npm run validate-i18n
npx tsc --noEmit
npm run typecheck:client
npm run build
npm test
npx vitest run tests/<file>.test.ts
npx vitest run tests/client-<name>.test.js
npm run lint
```

- Для локального запуска тестов нужен Node 22 (`.tools/node` или
  `$HOME/.local/share/node22/bin`); системный Node 26 не подходит для
  `better-sqlite3`.

## Типичные изменения

- **Новый REST-метод:** обработчик в `server/api/<domain>.ts` + регистрация
  плагина в `server/index.ts` (если новый файл) + вызов в `client/js/api.js` +
  тест в `tests/`.
- **Новая механика/правило:** чистая логика в `server/game/...`, подключение в
  `start.ts`/`service.ts`/`sync.ts` или соответствующем API, при необходимости
  колонка/таблица в `schema.sql` + явная миграция в `openDb()`.
- **Новый контент:** JSON в `data/` → Zod-схема в `server/schemas/` →
  кросс-валидация в `loader.ts` → ключи в `ru.json` и `en.json` → тест.
- **Новый экран:** `client/js/screens/<screen>.js` → маршрут и кнопка в
  `main.js`/`index.html` → стили в `style.css` (при необходимости) → тест
  `tests/client-*.test.js`.
- **Бой:** сервер — `server/game/battle/`, клиент — `screens/battle-map.js`,
  `client/js/battle/*`, `client/css/battle.css`; помнить про синхронность
  `client/js/battle/hex.js` и серверной геометрии.
- **Новый арт:** исходник в `import/` → скрипт нарезки в `scripts/` или
  `art_extraction/tools/` → runtime PNG в `client/assets/` → контракт в
  `art_extraction/` и тест на размеры/файлы.

## Важные инварианты

- Исполняемый код и тесты важнее прозы; `AGENTS.md` хранит детальные
  контракты по версиям, `docs/STATE.md` — краткое состояние, `docs/journal/` —
  историю решений и проверок.
- Комментарии в коде и commit-сообщения — на английском; документация в
  `docs/` и журнал — на русском.
- `import/` — территория человека: не удалять, не перемещать, не чистить.
- UI-строки — только через i18n, ключи синхронно в RU/EN.
- Не дублировать серверные расчёты на клиенте (награды, урон, цены, прогресс
  квестов); клиент — представление и ввод.
- Перед коммитом: оба `tsc`, `validate-data`, `validate-i18n`, `npm run lint`,
  `npm test`; коммит и push — только по явной просьбе пользователя.
- Ритуал «карта кода» описан в `AGENTS.md`: он велит сверить эту карту с
  деревом и обновить устаревшие пути.

## Где искать дальше

- `AGENTS.md` — детальные правила и хронология версий.
- `docs/STATE.md` — текущий статус, очередь, известные долги.
- `docs/journal/YYYY-MM-DD.md` — что менялось и почему.
- `docs/server-config.md`, `docs/server-admin.md`, `docs/testing-mcp.md`,
  `docs/world-simulation.md`, `docs/economy-plan.md`,
  `docs/profession-armor-sets.md`, `art_extraction/62-profession-armor-7-professions.md`, `docs/art-reserve.md`.
- `art_extraction/01-pipeline.md` … `60-compact-ui-icons.md` — арт-пайплайн
  и контракты по конкретным атласам.
