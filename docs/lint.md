# Lint и CI

`npm run lint` запускает **Biome 2.6** по исходникам (`server/`,
`client/js/`, `tests/`, `scripts/`). Форматтер намеренно выключен: это
отдельный проход, а не побочный эффект проверки. Конфиг — `biome.json`,
версия схемы привязана к установленной версии Biome.

## Что выключено и почему

- `style/noNonNullAssertion` — в коде около 1056 осознанных `!` после
  явных проверок. Включать правило без отдельного рефакторинга нельзя:
  это переписывание типов, а не lint-fix.
- `complexity/useOptionalChain` — 47 мест вида `a && a.b`; это стиль,
  а не ошибка. Optional chain можно внедрять постепенно.

Остальные правила `recommended` включены. Первый проход почистил реальные
находки: неиспользуемые импорты/переменные, `forEach` с возвратом,
assignment в условии, дублирующий `else if`, мёртвые функции и лишние
`Math.pow`/экранирования. Спорный случай — `agents.ts`: два `else if` с
`rng() < …` выглядят дублем для статики, но берут разные броски; там стоит
точечный `biome-ignore` с объяснением.

`npm run lint:fix` применяет только безопасные автофиксы. `--unsafe` уже
использовался один раз для мёртвых переменных; это не routine-команда —
после неё нужно смотреть diff и гонять тесты.

## Клиентский strict (поэтапно)

`client/tsconfig.json` остаётся мягким (`strict: false`), но появился
`client/tsconfig.strict.json`: он включает `strict: true` только для уже
переведённых файлов. Сейчас там `js/api.js`, `js/i18n.js`, `js/icons.js`,
`js/item-stats.js`, `js/map-biomes.js`, `js/portraits.js`,
`js/battle/backgrounds.js`, `js/battle/hex.js`, `js/battle/mob-sprites.js`,
`js/battle/weapon-effects.js`, `js/screens/bank.js`, `js/screens/feed.js`,
`js/screens/item-filters.js`, `js/screens/missions.js`, `js/tooltip.js`.

Порядок для следующего модуля:

1. Добавить JSDoc-типы (параметры, возвращаемые значения, `@typedef`).
2. Добавить файл в `include` строгого конфига.
3. `npm run typecheck:client:strict` должен быть зелёным.
4. Только после этого двигаться дальше.

Полный `--strict` по всему клиенту сейчас даёт **1662** ошибки (было 1946;
закрыты 15 модулей: api, i18n, icons, item-stats, map-biomes, portraits,
backgrounds, hex, mob-sprites, weapon-effects, bank, feed, item-filters,
missions, tooltip).
Включать всё разом нельзя: это заблокирует CI на тысячах аннотаций. Список
переведённых файлов растёт постепенно.

## CI

`.github/workflows/ci.yml` на каждый push в `master` и на pull request
запускает на Node 22:

1. `npm ci`
2. `npm run lint`
3. `npm test`
4. `npm run build`
5. `npm run typecheck:client:strict`
6. `npm run validate-data`
7. `npm run validate-i18n`

`better-sqlite3` на Ubuntu ставится prebuild-ом под Node 22; версия Node
берётся из `.nvmrc`.
