# Тестирование через Playwright MCP

Документ описывает воспроизводимую среду, в которой ИИ-агент проходит игру через реальный браузер, проверяет UI, сеть, консоль и состояние БД, не трогая основной сейв.

## 1. Что где лежит

| Файл | Назначение |
|---|---|
| `opencode.json` | Project-local MCP-сервер Playwright; версия закреплена, разрешён только `localhost:3100` |
| `scripts/start-mcp-test.sh` | Запуск отдельной игры для MCP-тестов |
| `server/api/testing.ts` | Test-only API; регистрируется только при `MCP_TEST_API=1` |
| `tests/mcp-test-api.test.ts` | Проверки test-only API |
| `.tools/mcp-test.db` | Тестовый сейв; Git игнорирует `.tools/` |
| `.playwright-mcp/` | Snapshots, screenshots и console logs; Git игнорирует каталог |

Основная `game.db` при этом не используется и не изменяется.

Конфигурация MCP в `opencode.json`:

```jsonc
{
  "mcp": {
    "servers": {
      "playwright": {
        "type": "local",
        "command": [
          "/home/alexey/.local/bin/node",
          "/home/alexey/.local/share/node22/lib/node_modules/@playwright/mcp/cli.js",
          "--browser=chromium",
          "--headless",
          "--viewport-size=1440x900",
          "--caps=testing,storage,vision,devtools",
          "--allowed-origins=http://localhost:3100",
          "--user-data-dir=/tmp/opencode/tw-playwright-profile"
        ]
      }
    }
  }
}
```

Версия Playwright MCP закреплена намеренно: обновление `latest` может изменить имена инструментов и формат snapshots.

Абсолютные пути — не стилистика, а рабочее требование. OpenCode стоит из
snap, а у snap-процесса PATH не содержит `~/.local/bin` (там живёт node 22):
голый `npx` не находится (`NotFound: ChildProcess.spawn`), а даже абсолютный
`npx` падает с кодом 127: shebang `#!/usr/bin/env node` — `env`
внутри snap-PATH node не находит. Поэтому пакет установлен глобально
(`npm i -g @playwright/mcp@0.0.86`) и запускается напрямую: `node …/@playwright/mcp/cli.js`.
Если переустанавливается или обновляется `~/.local/share/node22`, путь в
конфиге нужно поправить; при обновлении пакета — закрепить новую версию и в
конфиге.

## 2. Запуск

```bash
# Сохранить текущее состояние MCP-сейва
./scripts/start-mcp-test.sh

# Пересоздать MCP-сейв с нуля
./scripts/start-mcp-test.sh --reset
```

Скрипт выставляет:

```text
PORT=3100
GAME_DB=.tools/mcp-test.db
SEED_TEST_CHARACTERS=1
MCP_TEST_API=1
```

Проверка:

```bash
curl http://localhost:3100/health
opencode mcp list
```

Ожидается `✓ playwright connected`. Первый запуск Playwright MCP может скачать Chrome for Testing в `~/.cache/ms-playwright/`.

Логин тестовых персонажей: `tester` / `tester123`.

Тестовые персонажи: `Тест-Арсенал`, `Тест-Спецоружие`, `Тест-Крафт`, `Тест-Торговля`, `Тест-Броня`, `Тест-Фракции`. У каждого 10 уровень, 400 HP, 150 ОД, миллион жетонов, все предметы, рецепты, перки и навыки 100.

Для человеческого просмотра позднего оружия есть второй аккаунт: `preview` / `preview123`, персонаж `Тест-Гранатомёты` 22 уровня, **все 207 единиц оружия и 191 единица брони** в инвентаре, `РПГ-32` экипирован, 100 репутации во всех фракциях. MCP-сценарии по-прежнему используют `tester`; превью-аккаунт нужен только чтобы глазами посмотреть иконки и карточку оружия.

Остановить игру: закрыть фоновый процесс launcher-а или `Ctrl+C`. Запускать через `start-game.sh` с `PORT=3100` вручную не нужно — он не включает test API.

## 3. Test-only API

Маршруты существуют только при `MCP_TEST_API=1`. В обычном запуске они не регистрируются и отвечают `404`.

При наличии аккаунтов действует обычная авторизация: сначала логин, затем cookie `tw_sid` в запросах.

### `GET /api/testing/status`

Возвращает текущего персонажа, активный бой, кулдауны и счётчики:

```json
{
  "mode": "mcp-test",
  "dbFile": ".tools/mcp-test.db",
  "accountMode": true,
  "character": {
    "id": 1,
    "name": "Тест-Арсенал",
    "level": 10,
    "xp": 0,
    "hp": 400,
    "hpMax": 400,
    "apMax": 150,
    "money": 1000000,
    "locationId": "zarya",
    "factionId": null
  },
  "activeBattle": null,
  "dungeonRun": null,
  "cooldowns": {
    "arenaRemainingMs": 0,
    "restRemainingMs": 0
  },
  "counts": {
    "accounts": 1,
    "inventoryRows": 208,
    "items": 208,
    "mobs": 24,
    "locations": 22
  }
}
```

Когда бой идёт, `activeBattle` содержит `id`, `round`, `status`, `phase`, `currentActorId` и сжатую сводку участников (`id`, `kind`, `refId`, `hp`, `hpMax`, `hex`).

### `POST /api/testing/teleport`

Прямой перенос в локацию без проверки соседства и без случайных встреч. Локация валидируется, помечается посещённой, соседние открываются на карте.

```json
{ "locationId": "ash_road" }
```

Ошибки:

- `400 unknown_location`;
- `409 battle_already_active`;
- `409 active_dungeon_run`.

### `POST /api/testing/cooldowns/clear`

Снимает кулдауны текущего персонажа:

- арены — `arena_last_start_at:<id>`;
- отдыха — `characters.last_rest_at`;
- попрошайничества — `last_beggar_at:<id>`.

Тело запроса не нужно.

### `POST /api/testing/battle`

Запускает обычный бой с произвольными мобами, обходя ограничение «только Арена». Проверки уровня, существования мобов и «один активный бой» остаются.

```json
{
  "mobIds": ["pipe_rat", "ash_dog"],
  "isElite": [false, true],
  "isGolden": [false, false],
  "maxMobs": 5,
  "lang": "ru"
}
```

Ошибки: `400 invalid_mob_ids`, `400 unknown_mob`, `400 too_hard`, `409 battle_already_active`.

Этот маршрут не начисляет награду арены и не записывает её кулдаун.

### Пример через curl

```bash
COOKIE=/tmp/opencode/tw-cookie.txt

curl -s -c "$COOKIE" \
  -H 'Content-Type: application/json' \
  -d '{"login":"tester","password":"tester123"}' \
  http://localhost:3100/api/auth/login

curl -s -b "$COOKIE" \
  http://localhost:3100/api/testing/status

curl -s -b "$COOKIE" \
  -H 'Content-Type: application/json' \
  -d '{"locationId":"zarya"}' \
  http://localhost:3100/api/testing/teleport

curl -s -b "$COOKIE" \
  -H 'Content-Type: application/json' \
  -d '{"mobIds":["pipe_rat"]}' \
  http://localhost:3100/api/testing/battle
```

## 4. Работа через Playwright MCP

Базовый цикл:

1. `browser_navigate` на `http://localhost:3100`.
2. Войти как `tester / tester123`.
3. Выбрать тестового персонажа.
4. `browser_snapshot` — получить accessability-дерево и refs.
5. Действовать через refs или точные CSS-селекторы.
6. После каждого действия запрашивать новый snapshot: refs не переживают перерисовку DOM.

Полезные проверки:

- `browser_take_screenshot` — визуальная проверка;
- `browser_console_messages` — JS-ошибки;
- `browser_network_requests` / `browser_network_request` — REST-ответы;
- `browser_evaluate` — чтение состояния через `fetch`, только для проверки данных, не для обхода UI;
- `browser_wait_for` — ожидание появления/исчезновения текста;
- `browser_start_tracing` / `browser_stop_tracing` — trace неудачного сценария;
- `browser_start_video` / `browser_stop_video` — видео прогона.

Типовой smoke-сценарий:

```text
вход → выбор Тест-Арсенала → инвентарь → фильтр «Оружие» →
карта → Заря → Арена → гекс крысы → зона «Торс» →
победа → возврат в Зарю → проверка XP, лута, патронов и закрытого боя
```

После сценария полезно сравнить UI с API:

```js
async () => {
  const [character, inventory, active] = await Promise.all([
    fetch('/api/character').then((r) => r.json()),
    fetch('/api/inventory').then((r) => r.json()),
    fetch('/api/battle/active').then(async (r) => ({
      status: r.status,
      body: await r.json().catch(() => null),
    })),
  ]);
  return { character: character.character, inventory, active };
}
```

## 5. Матрица проверок

| Область | Кем проверять | Что обязательно сверить |
|---|---|---|
| Вход и аккаунт | любой персонаж | регистрация, вход, неверный пароль, выход, cookie после reload |
| Выбор персонажа | `tester` | список, выбор, удаление, лимит шести, сохранение выбора |
| Создание персонажа | новый аккаунт | 12 очков, границы статов, пол, 8 портретов, загрузка и кроп фото |
| Карта и переходы | `Тест-Арсенал` | видимость/туман, соседство, `travel`, encounter, возврат на карту |
| Локация | `Тест-Арсенал` | описание, ambient-фразы, хотспоты, NPC, магазин, отдых, актёры |
| Инвентарь | `Тест-Арсенал` | фильтры, карточка, экипировка/снятие, прочность, смена оружия |
| Крафт | `Тест-Крафт` | ингредиенты, мгновенный крафт, job и claim, таймер, тренер |
| Перки и профессия | `Тест-Арсенал` | требования, причины отказа, списание очков, пересчёт HP/AP |
| Фракции и квесты | `Тест-Фракции` | вступление, репутация, отдел магазина, три квеста, награда |
| Обычный бой | `Тест-Арсенал` | движение, LOS, поза, прицел, зоны, AP, магазин, перезарядка, победа/поражение |
| Спецоружие | `Тест-Спецоружие` | граната, дым/огонь, flare, энергооружие, overheat, friendly fire |
| Броня | `Тест-Броня` | зоны, поглощение, износ, ремонт, взрыв, armor skill |
| Торговля | `Тест-Торговля` | цена/инфляция/сток, покупка, продажа, частичная пачка патронов |
| Подземелья | персонаж нужного уровня | вход, комнаты, без лечения между комнатами, лут, смерть, выход |
| Локализация | любой экран | RU/EN без пропущенных ключей, числа и подстановки |
| Музыка и вкладка | любой экран | переключение музыки не глушит SFX, вторая вкладка блокируется |
| Сохранение | после длинного сценария | reload возвращает экран, HP/XP/лут/патроны совпадают с API |

После каждого изменения данных или i18n перезапускать сервер не нужно только при `tsx watch`; MCP-скрипт запускается без watch, поэтому после правок серверного кода его надо перезапустить.

## 6. Особенности SVG-поля боя

Accessability snapshot показывает гексы как набор `generic`, но клик по токену моба перехватывает `polygon.hex`, лежащий выше в SVG.

Правильный путь:

1. Найти координату гекса в snapshot или через `browser_evaluate`.
2. Кликнуть по `polygon[data-hex="q,r"]`.
3. Дождаться появления выбора зоны.
4. Нажать «Голова» / «Торс» / «Руки» / «Ноги».

Пример:

```text
browser_click target: polygon[data-hex="9,4"]
browser_click target: button:has-text("Торс")
```

Координатные клики `browser_mouse_click_xy` — резервный способ для нестандартных элементов, но их нельзя считать проверкой доступности UI.

## 7. Известные проблемы и ожидаемые ошибки

### Клики перестают доходить после входа

Иногда после отправки формы входа Playwright/headless Chrome перестаёт доставлять в страницу нативные мышь и клавиатуру. DOM-события и API при этом работают. Причина не установлена; это не ошибка игры.

Практика:

1. Закрыть браузер: `browser_close`.
2. Снова открыть `http://localhost:3100`.
3. Выбранный персонаж сохраняется в серверной сессии, повторный вход обычно не нужен.

`browser_evaluate` с `.click()` допустим как аварийный обход сломанного ввода, но не как доказательство того, что элемент реально кликабелен.

### Ожидаемые сообщения в консоли

- `401 /api/auth/me` до входа — норма.
- `404 /api/battle/active` без активного боя — норма.
- `ERR_BLOCKED_BY_CLIENT` для Google Fonts в headless-окружении — внешний шрифт, у игры есть системный fallback.

Перед выводами об ошибке нужно отличать эти случаи от настоящего исключения JS.

### Websocket не виден в network requests

Изменения боя приходят по `/ws/battle/:id`, а не через REST. После действия нужно делать новый snapshot и проверять DOM/журнал боя, а не ждать нового fetch.

### Повторный бой на Арене

Кулдаун 30 секунд. Для быстрого повторного сценария использовать:

```bash
curl -b "$COOKIE" -X POST http://localhost:3100/api/testing/cooldowns/clear
```

### Случайные встречи при тесте перехода

Для проверки конкретного экрана использовать `/api/testing/teleport`, а не `/api/travel`; обычный travel может начать бой или встречу с патрулём.

## 8. Безопасность

- `MCP_TEST_API=1` нельзя включать на публичном сервере: телепорт и произвольный бой обходят игровые ограничения.
- MCP разрешает браузеру только `http://localhost:3100`.
- Тестовая БД лежит в `.tools/` и не коммитится.
- Скриншоты, snapshots и console logs из `.playwright-mcp/` не коммитятся.
- Тестовый аккаунт и пароль предназначены только для локального сейва.

## 9. Проверки после изменений

```bash
npm test
npx vitest run tests/mcp-test-api.test.ts
npx tsc --noEmit
npm run typecheck:client
```

Для test API отдельный прогон:

```bash
# .tools/node появляется после первого запуска start-game.sh / start-mcp-test.sh
.tools/node/bin/node node_modules/vitest/vitest.mjs run tests/mcp-test-api.test.ts
```

Если `.tools/node` ещё нет, используйте проверенную обёртку Node 22:

```bash
npm exec --yes --package=node@22 -- node node_modules/vitest/vitest.mjs run tests/mcp-test-api.test.ts
```

## 10. Остановка и очистка

```bash
# остановить сервер: Ctrl+C в его терминале
# удалить тестовый сейв
rm -f .tools/mcp-test.db .tools/mcp-test.db-shm .tools/mcp-test.db-wal

# удалить артефакты браузера
rm -rf .playwright-mcp
```

Основную `game.db` эти команды не затрагивают.
