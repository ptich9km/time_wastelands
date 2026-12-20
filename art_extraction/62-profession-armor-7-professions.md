# 62. Профессиональная броня: 5 новых профессий (v1.50)

Дополнение к `40-profession-armor-atlases.md`: листы для `stalker`,
`mercenary`, `medic`, `trader`, `scavenger` (5 листов × 6 сетов × 5 предметов
= 150 иконок). Контракт: `docs/profession-armor-sets.md`.

## Листы Qwen (2048×2048, 1:1)

| Лист в `import/` | Профессия | Сеты (слева направо в колонках) |
|---|---|---|
| `STALKER_profession_armor_6x6_slots.png` | Сталкер | `stalker_l6_scout`, `stalker_l9_tracker`, `stalker_l12_ranger`, `stalker_l15_shadow`, `stalker_l18_nightowl`, `stalker_l21_legend` |
| `MERCENARY_profession_armor_6x6_rows.png` | Наёмник | `merc_l6_contractor`, `merc_l9_legionnaire`, `merc_l12_commando`, `merc_l15_veteran`, `merc_l18_wardog`, `merc_l21_warlord` |
| `MEDIC_profession_armor_6x6_slots.png` | Медик | `medic_l6_orderly`, `medic_l9_fieldmedic`, `medic_l12_surgeon`, `medic_l15_rescuer`, `medic_l18_doctor`, `medic_l21_archmedic` |
| `TRADER_profession_armor_6x6_slots.png` | Торговец | `trader_l6_peddler`, `trader_l9_merchant`, `trader_l12_broker`, `trader_l15_magnate`, `trader_l18_guildmaster`, `trader_l21_baron` |
| `SCAVENGER_profession_armor_6x6_slots.png` | Мусорщик | `scav_l6_ragpicker`, `scav_l9_forager`, `scav_l12_tinker`, `scav_l15_salvager`, `scav_l18_junklord`, `scav_l21_archscav` |

Раскладка: **6 колонок × 6 рядов**, 36 равных ячеек, плоский маджента
`#FF00FF`. Для `stalker/medic/trader/scavenger` — slot-row layout: колонки =
6 сетов, ряды = head / torso / jacket / legs / boots и пустой шестой ряд
(водяной знак Qwen остаётся в пустом ряду). Для `mercenary` из-за длинных
плащей ряд-раскладка давала перекрытие, поэтому использован row layout:
ряды = 6 сетов, колонки = head / torso / jacket / legs / boots + spare-предмет
(ремень/сумка/фляга/одеяло/ранец), spare-колонка отбрасывается, водяной знак
лежит на spare-предмете последнего ряда. Старые неудачные листы
`STALKER_profession_armor_6x6.png` и `MERCENARY_profession_armor_6x6_slots.png`
оставлены в `import/` как черновики и не используются.

## Нарезка

Slot-row листы (stalker/medic/trader/scavenger):
```bash
python3 scripts/cut-profession-armor-atlas.py import/STALKER_profession_armor_6x6_slots.png \
  --sets stalker_l6_scout,stalker_l9_tracker,stalker_l12_ranger,stalker_l15_shadow,stalker_l18_nightowl,stalker_l21_legend \
  --out client/assets/icons/equipment
```
Скрипт ищет 5 рядов по alpha-проекции (row gap 4), затем для каждого ряда
подбирает минимальный горизонтальный gap, дающий ровно 6 фигур (сплитующиеся
пары ботинок и тесные куртки обрабатываются отдельно), и режет 96×96 RGBA
`--figure-h 88 --align center --despill-fringe`.

Row layout наёмника:
```bash
python3 scripts/cut-profession-armor-atlas.py import/MERCENARY_profession_armor_6x6_rows.png \
  --sets merc_l6_contractor,merc_l9_legionnaire,merc_l12_commando,merc_l15_veteran,merc_l18_wardog,merc_l21_warlord \
  --layout rows --out client/assets/icons/equipment
```
Pяды делятся по минимумам проекции около равных границ (длинные плащи могут
касаться соседнего ряда на несколько пикселей); spare-колонка (6-я) не
сохраняется.

## Промпты

Полные промпты сохранены в `art_extraction/prompts-v150/`
(`{stalker,medic,trader,scavenger}_slots_prompt.txt` для slot-row и
`mercenary_rows_prompt.txt` для row-раскладки); компактный контракт для
повторной генерации — тот же, что в `40-profession-armor-atlases.md`:
1:1 2048×2048, 6×6, flat `#FF00FF`, chunky cel-shaded иконки 96×96, без
текста/рамок/теней/тонких деталей; колонки/ряды и палитра профессии
перечислены в `scripts/add-profession-armor.py` (`SETS`, `TIERS`) и в
`docs/profession-armor-sets.md`.

## Проверка

- 150 иконок в `client/assets/icons/equipment/<set>_<slot>.png` — 96×96 RGBA.
- `scripts/add-profession-armor.py` создаёт 42 сета (210 предметов + 210
  чертежей + 210 рецептов) и распределяет 210 чертежей по наградам военкомата.
- `scripts/gen-notebook-blueprints.py` строит 563 эскиза и 438 страниц
  свитков-чертежей (`scroll_<outputId>.png`), включая новые 210.
- Тесты: `tests/v042-profession-armor.test.ts` проверяет 42 сета и наличие
  всех 150 иконок; обновлены счётчики в `stage-c5`, `v028`, `v06-armor-sets`,
  `v074`, `stage-c6c`, `v099`.
