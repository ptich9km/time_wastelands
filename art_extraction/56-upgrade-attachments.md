# 56 — Схема улучшений и иконки насадок (v0.75)

## Зачем

Вкладка «Улучшения» показывала три строки текста (точность, магазин,
дальность). Вместо плоского списка при выборе оружия открывается схема с
тремя слотами-насадками: дульная насадка (точность), оптический прицел
(дальность), два магазина, перемотанные скотчем (дополнительный магазин).
В каждом слоте указано, что улучшается, текущий и следующий уровень, цена и
кнопка улучшения.

## Контракт

| Слот | Стaт | Иконка | Размер |
|---|---|---|---|
| Дульная насадка | `accuracy` | `client/assets/icons/upgrades/muzzle.png` | 96×96 RGBA |
| Оптический прицел | `range` | `client/assets/icons/upgrades/scope.png` | 96×96 RGBA |
| Дополнительный магазин | `magazine` | `client/assets/icons/upgrades/magazine.png` | 96×96 RGBA |

Иконки генерируются детерминированно скриптом
`scripts/gen-upgrade-attachments.py` (Pillow, суперсэмплинг 4×, толстый
тёмный контур, cel-shading в палитре игры): два магазина перемотаны серо-
бежевой лентой-скотчем; оптика с трубами, кольцами и линзами; дульный тормоз
на стволе с прорезями. Перегенерация:

```bash
python3 scripts/gen-upgrade-attachments.py
```

## UI

- `client/js/screens/craft.js`: `UPGRADE_SLOTS` и `UPGRADE_SLOT_ORDER` связывают
  стат с иконкой и подписью. `renderUpgrades` рисует список выбора оружия
  (`.upgrade-weapon-pick`, активный класс `.active`), а под ним схему
  выбранного оружия (`.upgrade-schematic`): слева крупная иконка оружия,
  справа `.upgrade-slots` из слотов `.upgrade-slot[data-stat]`.
- Слот содержит `.upgrade-slot-icon` (72×72), название стата
  (`ui.inventory.upgrade.*`), название насадки (`ui.craft.upgrade.slot.*`),
  шкалу уровней `.upgrade-pip`, сводку, цену/нехватку и кнопку «Улучшить»
  или «Максимум». У мечевого оружия сервер отдаёт только точность — схема
  показывает один слот, у стрелкового — три.
- CSS: `.upgrade-schematic`, `.upgrade-slots`, `.upgrade-slot`,
  `.upgrade-weapon-list` в `client/css/style.css`; на ширине ≤1100 px схема
  складывается в одну колонку.
- i18n: `ui.craft.upgrade.schematic`, `ui.craft.upgrade.slot.{accuracy,range,magazine}`,
  обновлённый `ui.craft.upgrade.hint` в обоих словарях.

## Проверка

`tests/v075-upgrade-schematic.test.ts` проверяет три PNG 96×96 и хуки в
`craft.js`/`style.css`; `tests/client-screens.test.js` проверяет три слота,
иконки, подписи, переключение оружия в списке и вызов `upgradeItem`.


## Заказ арта: один атлас, три элемента × три качества

Один лист 1:1 2048×2048, сетка 3×3 (равные квадратные ячейки), заняты все
девять панелей. Строки: магазины, прицелы, дульные насадки; столбцы: качества
I–III. В каждой строке один и тот же силуэт, качество меняется слева направо.
Отдельной пустой панели под водяной знак нет — в промте явно сказано «no
watermark»; если генератор всё же поставит знак поверх панели, лист нужно
перегенерировать.

| Панели | Что | Рантайм после нарезки |
|---|---|---|
| 1–3 | магазины I–III | `magazine_1..3.png` |
| 4–6 | прицелы I–III | `scope_1..3.png` |
| 7–9 | дульные насадки I–III | `muzzle_1..3.png` |

Исходник: `import/upgrade_attachments_atlas.png`. После нарезки подключить
выбор иконки по уровню улучшения (предположительно качество следующего
уровня, на максимуме — III).

### Нарезка

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/upgrade_attachments_atlas.png --out client/assets/icons/upgrades \
  --cols 3 --rows 3 \
  --names magazine_1,magazine_2,magazine_3,scope_1,scope_2,scope_3,muzzle_1,muzzle_2,muzzle_3 \
  --canvas-w 96 --canvas-h 96 --figure-h 88 --align center --despill-fringe
```
