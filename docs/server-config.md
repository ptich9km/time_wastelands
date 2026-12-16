# Серверный конфиг: баланс и спавн

Основной файл: `data/config/server.conf`.

Это обычный текстовый INI-подобный конфиг:

- секции: `[server]`, `[balance.hit]`, `[spawn.golden]`;
- параметры: `key = value`;
- комментарии: строки, начинающиеся с `#` или `;`; inline `#` тоже работает;
- значения — JSON, если похожи на JSON (числа, строки в кавычках, массивы,
  объекты, `true/false`), иначе обычная строка.

Старый `data/config/server.json` (JSONC) читается только как fallback, если
`server.conf` отсутствует. Для новых правок используй `.conf`.

## Безопасность LAN-режима (v0.92)

- По умолчанию сервер слушает только `127.0.0.1`. Для локальной сети запускай
  `./start-game.sh --lan` (Windows: `start-game.cmd -Lan`) или задай
  `HOST=0.0.0.0`.
- Пока в базе нет ни одного аккаунта, API доступен только с самой машины
  сервера (localhost); удалённый LAN-клиент получает `403 local_only`.
- Первый аккаунт создаётся локально (localhost) или из серверной консоли
  (`account create <login> <password>`). До этого удалённая регистрация
  отвечает `local_bootstrap_required`, поэтому чужой клиент не может присвоить
  старых персонажей без аккаунта.
- Дальше регистрация зависит от `registration`: `open` — LAN-клиенты могут
  регистрироваться сами (с ограничением частоты), `closed` — только
  администратор из консоли.
- Управление сервером и аккаунтами живёт только в локальной консоли:
  `account list|create|passwd|kick|ban|unban`, `backup`, `wipe`, `restore`,
  `stop`, `restart`.
- Тестовый API `/api/testing/*` (`MCP_TEST_API=1`) не включается на
  не-loopback адресе без явного `MCP_TEST_API_ALLOW_REMOTE=1`.
- В режиме аккаунтов чужие бои закрыты: состояние, подсветка, действия и
  websocket боя доступны только участникам.

## Приоритет

1. `PORT` / `HOST` из окружения — сильнее файла.
2. `data/config/server.conf` — переопределяет `data/config/battle.json`.
3. `data/config/battle.json` — база.

`balance` и `spawn` — глубокие частичные overrides, а не полная копия
`battle.json`. Можно указать только изменяемые поля. Массивы (например,
`packSizeByLevel`) заменяются целиком.

## Пример

```ini
[server]
port = 3000                 # default: 3000; range: 1..65535; PORT env wins
host = "127.0.0.1"          # default: 127.0.0.1; HOST env wins
logLevel = "info"           # fatal|error|warn|info|debug|trace|silent
secureCookies = false       # default: false; true only behind TLS
trustProxy = false          # default: false; true only behind a reverse proxy
registration = "open"       # open|closed; first account always local/console only

[load]
maxMobs = 3                 # default: 3; range: 1..12
arenaCooldownSeconds = 30   # default: 30; range: 0..
disconnectedSkipSeconds = 30 # default: 30; range: 0..

[actors]
total = 0                   # default: 0; 0 = per-location min/max; 1..200000
countMin = 1                # default: 1; range: 1..10000
countMax = 10               # default: 10; range: 1..10000; >= countMin
reseed = false              # default: false; true regenerates an existing cast

[balance.damage]
critChanceBase = 5          # default: 5; range: 0..100
critMultiplier = 1.5        # default: 1.5; range: > 0

[spawn]
packMin = 3                 # default: 3; range: >= 1; <= packMax
packMax = 5                 # default: 5; range: >= 1
packSizeMultiplier = 100    # default: 1; range: > 0; load-test preset
maxPackSize = 12            # default: 12; range: 1..16
eliteChance = 0.1           # default: 0.1; range: 0..1
```

Полный список параметров с дефолтами и пределами — в комментариях внутри
`data/config/server.conf`.

## Размеры пачек

- `spawn.packSizeByLevel` — только случайные встречи на дороге
  (`rollEncounter`);
- `spawn.packSizeMultiplier` — общий множитель для дорожных встреч, клеток
  шахты и боссов шахты;
- `spawn.maxPackSize` — жёсткий предел, по умолчанию 12; максимум 16, потому
  что на поле 16×8 ровно 16 hex-слотов для мобов.

Шахты берут базовый размер из `data/dungeons.json` (`room.packSize`), а не из
`packSizeByLevel`. Поэтому «100×» задаётся через `packSizeMultiplier`. Даже
при `packSizeMultiplier: 100` бой будет не больше `maxPackSize`.

## Примеры для теста нагрузки

1000 стаб-игроков на весь мир (примерно поровну по локациям):

```ini
[actors]
total = 1000
reseed = true
```

`reseed = true` нужен один раз, чтобы пересоздать уже существующий каст.
После перезапуска и первого открытия локации можно вернуть `false`.

Больше врагов в каждой встрече и в шахтах:

```ini
[spawn]
packMin = 6
packMax = 12
packSizeByLevel = [{"maxLevel": 99, "min": 6, "max": 12}]
packSizeMultiplier = 100
maxPackSize = 12
encounterChanceMultiplier = 2.0

[load]
maxMobs = 12
```

Быстрый цикл арены и отключённых игроков:

```ini
[load]
maxMobs = 6
arenaCooldownSeconds = 0
disconnectedSkipSeconds = 5
```

Жёсткий урон/броня:

```ini
[balance.damage]
critChanceBase = 20
critMultiplier = 2.5

[balance.armor]
maxAbsorb = 50
diminishingAfter = 25

[balance.apCosts]
shootLight = 5
shootMedium = 7
```

## Что смотреть

- `GET /health` — версия конфига, `maxMobs`, кулдаун арены и
  `encounterChanceMultiplier`.
- Консоль сервера (`tw>`) — `help`, `status`, `account ...`.
- `GET /api/testing/status` — при `MCP_TEST_API=1` отдаёт `serverConfig` и
  полный `spawn`.
- `npm run validate-data` — после правок; неверный override упадёт здесь.
- `npm run sim` — массовый прогон боя с загруженным конфигом.

## Предупреждение

`data/config/server.conf` влияет и на тесты, потому что тесты используют
`loadGameData()`. Если крутишь баланс для ручного теста, возвращай безопасные
значения перед полным `npm test`, либо запускай тесты с временной копией
конфига.
