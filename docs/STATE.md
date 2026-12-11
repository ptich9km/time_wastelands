# Current state

Состояние на 2026-12-11. Ветка `master`, синхронизирована с `origin/master`.
На момент записи HEAD: `f09c7d0` (`chore: pin Node 22 via engines and .nvmrc`).
Актуальный HEAD всегда: `git log -1 --oneline`.

Runtime: Node 22.x (`.nvmrc` + `engines`). Системный Node 20 не грузит
`better-sqlite3` (ABI 127 vs 115); лаунчеры берут Node из `.tools/node`.

## Что сейчас в игре

- **Мир:** 60 локаций на поле 360×360 и графе дорог, 4 города + торговый
  лагерь, телепорты. OOS-стратегия с 5-минутным тиком: контроль, гарнизоны,
  запасы, отношения, блокады. Карта красит территорию по контроллеру,
  показывает фракционные базы, постоянную легенду, скролл и зум.
- **Бой:** гексы 32×16 (Арена 16×8), LOS, укрытия и позы, прицеливание,
  тактическая очередь действий, активные способности, спецоружие
  (ракеты/огонь/дым/энергия), ИИ `brute/skirmisher/pack/support`,
  элита/золотые/боссы с фазами.
- **Персонаж:** 22 уровня, 6 статов + свободные очки, 77 перков в 5 ветках,
  воинские звания, psi, 7 профессий, навыки, 36 сетов брони с качеством,
  износ/ремонт/апгрейды, рюкзаки и вместимость.
- **Экономика:** магазины с лотами и контрактами, банк, крафт (388 рецептов),
  разбор, миссии военкомата, караваны, агенты, фракционные жетоны и heat.
- **Аккаунты:** до 6 персонажей, scrypt + соль, cookie-сессии, rate-limit
  логина; LAN-лобби и совместные бои.

## Цифры (2026-12-11)

- Данные: 728 предметов (207 оружия, 191 броня, 278 свитков-рецептов),
  388 рецептов, 36 сетов, 48 мобов, 7 подземелий, 77 перков, 5131 ключ RU/EN.
- Иконки: 422 equipment — все 96×96; loot — 41×96 и 10×32 (нет исходников).
- Тесты: 1650/1650, 164 файла, ~39 с. Серверный и клиентский `tsc` зелёные
  (клиент пока `strict: false`).
- `npm run lint`: Biome 2.6, 0 диагностик. `noNonNullAssertion` и
  `useOptionalChain` выключены осознанно (`docs/lint.md`).
- `npm run typecheck:client:strict`: зелёный для 15 модулей (`api.js`,
  `i18n.js`, `icons.js`, `item-stats.js`, `map-biomes.js`, `portraits.js`,
  `battle/backgrounds.js`, `battle/hex.js`, `battle/mob-sprites.js`,
  `battle/weapon-effects.js`, `screens/bank.js`, `screens/feed.js`,
  `screens/item-filters.js`, `screens/missions.js`, `tooltip.js`); полный
  strict — 1662 ошибки.
- `validate-data`: валидно + ожидаемые `levelRange` warnings.
  `validate-i18n`: ru/en по 5131 ключу.

## Next

1. Клиентский `strict`: переведены 15 модулей (`api.js`, `i18n.js`,
   `icons.js`, `item-stats.js`, `map-biomes.js`, `portraits.js`,
   `battle/backgrounds.js`, `battle/hex.js`, `battle/mob-sprites.js`,
   `battle/weapon-effects.js`, `screens/bank.js`, `screens/feed.js`,
   `screens/item-filters.js`, `screens/missions.js`, `tooltip.js`) в
   `client/tsconfig.strict.json`. Полный strict — 1662 ошибки
   (1067 `TS7006`, 355 `TS7005`, 245 `TS2339`, 102 `TS7034`, 80 `TS7053`).
   Следующие модули добавлять по одному.
2. P3-чистка: мёртвый `damageOutsideRange`, мёртвое поле `stopAtRange`.
3. Rate-limit: сейчас process-local и сбрасывается рестартом. Если сервер
   окажется за reverse-proxy, нужен `trustProxy`/ключ по `X-Forwarded-For`.
4. Продуктовый бэклог: abilities у высокоуровневых мобов (42/48 пустые,
   из них 18 boss-tier), 5 резервных видов, лазер роботов, городские
   хотспоты, ракетный blast у мобов.
5. Арт: 10 loot-иконок 32×32 без исходников; свитки делят 4 иконки;
   исходники лаунчеров/Gauss/energy 2.2–6.5:1 (нужен реген 1.6:1).

## Known issues

- Set HP/AP и dodge не переписывают `characters.hp_max/ap_max`: отдых и
  регенерация вне боя капятся сохранённым максимумом.
- Онлайн-регенерация требует открытой вкладки; бой и оффлайн не тикают.
- `tsx watch` может умереть при временно несогласованных `data/quests.json`
  и `server/schemas/quests.ts`; лечится `touch server/index.ts`.
- `validate-data` печатает ожидаемые `levelRange` warnings — не «чинить»
  без отдельной балансовой задачи.
- Medicine skill остаётся абсолютной кривой (`value × 0.2`); armor skill
  уже уровневая.
- Мобы стреляют общим трейсером: участник не несёт теги оружия, поэтому
  моб с ракетницей не вызывает `applyRocketBlast`.
- 10 loot-иконок остаются 32×32; свитки рецептов делят 4 иконки.
- Комментарий в `server/db/character-repo.ts` всё ещё говорит, что foreign
  keys выключены, хотя `db.pragma('foreign_keys')` возвращает `1`.
- Cookie `tw_sid` без `Secure`, потому что TLS не поддерживается (LAN);
  rate-limit логина не сохраняется между рестартами.
- HTTPS push через VS Code credential helper не работает, SSH работает
  (локальная среда).

## Внешнее ревью (2026-12-11)

Сырые отчёты: `journal/audit11122026_1.txt` (бой),
`journal/audit11122026_2.txt` (экономика),
`journal/audit11122026_3.txt` (данные/API). Это гипотезы, а не факты:
отчёт №1 не запускал тесты/симуляцию, отчёты №2–№3 сделаны по чужому
коммиту `b3c9869`, где ещё нет `strategy.ts`/`sim-strategy.ts`.

Подтверждено и исправлено: `damageReduction` не работал против выстрелов
игрока и взрывов; `location_pois` переживал удаление персонажа; продажа
в магазине платила 50% там, где каталог показывал 70%.

Проверено и не подтвердилось на HEAD: unsalted SHA-256 (сейчас scrypt),
обход `MCP_TEST_API` по hostname, RCE через тело профессии, таблица
`battle_participants`, «караван теряет лут без компенсации», износ
комбинезона ×4, aim до 100%, двойной ammo-settle, `meleeMaxDamage` без
износа.

## Closed (свежее)

- 2026-12-11: карта территории и баланс OOS; гарнизоны, нейтралы, агенты,
  стратегическая экономика; фиксы щита, POI, тренда магазина, rate-limit
  логина, Node 22 pin. Отчёты ревью закоммичены как `docs/journal/audit*`.
  README переписан под текущую игру, добавлен favicon (SVG + 32/180 PNG).
  Biome 2.6 настроен, первый lint-проход чистый; GitHub Actions на Node 22
  запускает lint, тесты, обе проверки типов, strict-проверку клиента и
  валидацию данных/переводов. На strict переведены 15 модулей: api, i18n,
  icons, item-stats, map-biomes, portraits, backgrounds, hex, mob-sprites,
  weapon-effects, bank, feed, item-filters, missions, tooltip.
- 2026-12-10: рынок и лоты, военкомат, профессии, броня, иконки 96×96,
  карта биомов и общие фоны. Полная история — `docs/journal/`.
