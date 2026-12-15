# 56 — Схема улучшений и насадки трёх качеств (v0.75–v0.76)

## Зачем

Вкладка «Улучшения» показывала три строки текста (точность, магазин,
дальность). Вместо плоского списка при выборе оружия открывается схема с
тремя слотами-насадками: дульная насадка (точность), оптический прицел
(дальность), два магазина, перемотанные скотчем (дополнительный магазин).
В каждом слоте указано, что улучшается, текущий и следующий уровень, цена и
кнопка улучшения.

## Контракт

Один атлас 1:1 2048×2048, сетка 3×3 (равные квадратные ячейки), заняты все
девять панелей. Строки: магазины, прицелы, дульные насадки; столбцы: качества
I–III. Исходник — `import/upgrade_attachments_atlas.png` (gitignored).

| Панели | Что | Рантайм |
|---|---|---|
| 1–3 | магазины I–III | `client/assets/icons/upgrades/magazine_1..3.png` |
| 4–6 | прицелы I–III | `client/assets/icons/upgrades/scope_1..3.png` |
| 7–9 | дульные насадки I–III | `client/assets/icons/upgrades/muzzle_1..3.png` |

Все рантайм-иконки — 96×96 RGBA. Старые одиночные
`magazine.png/scope.png/muzzle.png` удалены.

### Нарезка

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/upgrade_attachments_atlas.png --out client/assets/icons/upgrades \
  --cols 3 --rows 3 \
  --names magazine_1,magazine_2,magazine_3,scope_1,scope_2,scope_3,muzzle_1,muzzle_2,muzzle_3 \
  --canvas-w 96 --canvas-h 96 --figure-h 88 --align center --despill-fringe
```

### Промт (для истории)

```text
ONE 2048x2048 PNG, exact 3x3 grid, nine equal square cells. Flat solid magenta #FF00FF background everywhere. Nine chunky side-view game inventory icons, one per cell, centered, filling about 70% of the cell, readable at 64x64. Thick dark contour, clean cel shading, warm post-apocalyptic palette. No full weapons, no hands, no text, no letters, no numbers, no background shadows, no frames, no drawn grid lines, no watermark, no thin details.

Row 1 — two rifle box magazines standing side by side, joined across the middle by one wide band:
1. Quality I: worn scratched dull gunmetal, dirty beige duct-tape band, rust spots, dented floor plates.
2. Quality II: cleaner blued-steel, dark olive reinforced cloth-tape band with a wide steel clamp, brass floor plates.
3. Quality III: polished dark steel, wide machined aluminum clamp with brass plates, clean edges, subtle cyan strip.

Row 2 — one short-to-medium optic scope tube with flared objective, eyepiece and two wide mount rings:
4. Quality I: dull scratched black tube, one ring wrapped in dirty beige tape, cloudy green lens, rust spots.
5. Quality II: blued-steel tube, two solid cast rings, clean blue lens, olive body panels, brass turret caps.
6. Quality III: precision long optic, reinforced rings, polished dark steel, bright cyan lens, brass adjustment turret, subtle amber ring.

Row 3 — one short thick barrel stub with a chunky rectangular muzzle brake and three large side ports:
7. Quality I: rough rusty pipe-like brake, uneven wide slots, dirty cloth wrap at barrel base.
8. Quality II: machined blued-steel brake, three clean wide ports, brass thread collar.
9. Quality III: heavy polished compensator, three large cut ports, brass end plate, faint amber glow in the ports.
```

## UI

- `client/js/screens/craft.js`: `UPGRADE_SLOTS` связывает стат с частью
  (`muzzle`/`scope`/`magazine`) и подписью. `renderUpgrades` рисует список
  выбора оружия (`.upgrade-weapon-pick`, активный класс `.active`), а под ним
  схему выбранного оружия (`.upgrade-schematic`): слева крупная иконка оружия,
  справа `.upgrade-slots`.
- Качество в слоте = `min(3, level + 1)`: уровень 0 показывает качество I,
  уровень 1 — II, максимум (2 или 3) — III. Подпись качества —
  `ui.craft.upgrade.quality`.
- Слот содержит `.upgrade-slot-icon` (72×72), название стата
  (`ui.inventory.upgrade.*`), название насадки (`ui.craft.upgrade.slot.*`),
  качество, шкалу уровней `.upgrade-pip`, сводку, цену/нехватку и кнопку
  «Улучшить» или «Максимум». У мечевого оружия сервер отдаёт только точность
  — схема показывает один слот, у стрелкового — три.
- CSS: `.upgrade-schematic`, `.upgrade-slots`, `.upgrade-slot`,
  `.upgrade-slot-quality`, `.upgrade-weapon-list` в `client/css/style.css`;
  на ширине ≤1100 px схема складывается в одну колонку.

## Проверка

`tests/v075-upgrade-schematic.test.ts` проверяет девять PNG 96×96, отсутствие
старых одиночных иконок и хуки в `craft.js`/`style.css`;
`tests/client-screens.test.js` проверяет три слота, качество I по умолчанию,
переключение оружия (качество II для уровня 1) и вызов `upgradeItem`.


## Ближний бой — урон вместо точности (v0.78)

У ножа или дубины «повышение точности» — бессмыслица. Для ближнего оружия
(`weaponCategory: 'melee'`) сервер отдаёт один слот `damage`: заточка,
усиление и дополнительные травмирующие элементы. Каждый уровень даёт
`+damagePerLevel%` к нижней и верхней границе урона (сейчас 10% в
`battle.json itemCondition.upgrades.damagePerLevel`, максимум 3 уровня).

| Слот | Стат | Иконки | Размер |
|---|---|---|---|
| Заточка и шипы | `damage` | `client/assets/icons/upgrades/melee_1..3.png` | 96×96 RGBA |

Иконки — временные процедурные (`scripts/gen-melee-upgrade-art.py`): клинок
с заточенной кромкой (I), с зубцами на обухе и стальной накладкой (II), с
крупными шипами и латунной гардой (II). Их можно заменить рисованным атласом
с теми же именами (3×? 1:1 2048×2048, 2×2, панели 1–3, 4-я пустая маджента).

Код: `UPGRADE_SLOTS.damage.part = 'melee'`; `upgradeOptionsFor` в
`server/api/inventory.ts` для melee возвращает только `damage`;
`effectiveWeapon` в `condition.ts` умножает урон; старые уровни
`upgrade_accuracy` у ближнего оружия переносятся в `upgrade_damage`
миграцией `server/game/items/migrate-upgrades.ts` при старте сервера.
