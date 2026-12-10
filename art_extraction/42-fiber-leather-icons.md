# 42 — Атлас базовых материалов (8 иконок, с запасом)

## Зачем

Нужны нормальные иконки для новых материалов и заодно единый набор для базовой
цепочки крафта (чтобы `plant_fiber/leather/thread/rope/rat_pelt` были в одном
стиле).

Сейчас `plant_fiber` и `leather` стоят как временные плейсхолдеры в
`client/assets/icons/loot/`.

## Контракт

| Параметр | Значение |
|---|---|
| Исходник | `import/atlas_basic_materials.png` |
| Сетка | **4×4**, 8 занятых панелей, 8 пустых (запас) |
| Размер листа | **2048×2048** (ячейка 512×512) |
| Рантайм | 96×96 RGBA (актуальный размер material/loot-иконок; см. `scripts/recut-item-icons.py`, AGENTS v0.39) |
| Фон | плоская маджента `#FF00FF`, без градиента и теней |
| Стиль | плотная цел-шейдинг иконка, толстый тёмный контур, один свет сверху-слева, читаемый силуэт при даунскейле в UI (слоты 88/68 px) |

## Порядок панелей (8 видов)

| # | id (реальный item id) | Что на панели | Статус |
|---|---|---|---|
| 1 | `plant_fiber` | пучок сухого растительного волокна, перевязан в середине | нужен сейчас (плейсхолдер) |
| 2 | `leather` | сложенный кусок выделанной кожи с грубым краем/стежками | нужен сейчас (плейсхолдер) |
| 3 | `thread` | катушка/моток грубой нити | есть иконка, можно обновить для единого стиля |
| 4 | `rope` | моток верёвки | есть иконка, можно обновить |
| 5 | `rat_pelt` | свернутая крысиная шкура | есть иконка, можно обновить |
| 6 | `scrap_metal` | кучка металлического лома/болтов/обломков | есть иконка, можно обновить |
| 7 | `polymer` | кусок/осколки полимера или синтетической пластины | есть иконка, можно обновить |
| 8 | `wood` | связка коротких деревянных планок/щепы | есть иконка, можно обновить |
| 9–16 | — | пустая маджента (запас под будущие материалы) | резерв |

Панели 9–16 не именуются в `--names`.

## Силуэты (критично)

- `plant_fiber`: один цельный пучок сухих волокон/луба, перевязан ниткой. Цвета бледно-зелёный/соломенный/оливковый. Не трава, не ветка, не верёвка, не отдельные тонкие волоски.
- `leather`: один кусок коричневой выделанной кожи, сложенный вдвое. Видны утолщённый край и 2–3 грубых стежка. Не одежда, не ботинок, не сумка.
- `thread`: катушка или плотный моток грубой серо-бежевой нити. Читается как нить, не как верёвка.
- `rope`: толстый моток верёвки, коричнево-бежевый. Толще и грубее нитей, без тонких концов.
- `rat_pelt`: свернутая шкура грызуна, серо-бурая, один силуэт, без лап/хвоста отдельными тонкими линиями.
- `scrap_metal`: компактная кучка ржавого металлолома (2–3 куска), серый/ржавый металл.
- `polymer`: 2–3 куска синтетического полимера, грязно-белый/серо-голубой, гладкие фасеты.
- `wood`: 2–3 короткие деревянные планки/щепки, тёплый коричневый, без тонких щепок.

## Ограничения

- Квадрат 2048×2048, сетка 4×4, ровно 16 ячеек.
- Плоская маджента `#FF00FF` фоном, без градиента, без теней, без текста, без рамок, без номеров.
- Каждый объект занимает центральные ~70% ячейки и не касается краёв.
- Без мелких тонких деталей (нет отдельных волосков, тонких нитей, цепочек, иголок).
- Чанки силуэта должны пережить даунскейл до 96×96 (и читатьcя в слотах 88/68 px).
- Не рисовать оружие, броню, контейнеры, UI.

## Промпт (Kimi / Qwen)

Square 2048×2048 sprite sheet, 4×4 grid (16 equal cells). Flat magenta background #FF00FF. 8 post-apocalyptic crafting material icons, chunky readable silhouettes, cel-shaded, thick dark outline, single top-left light. No text, no labels, no frames, no shadows, no thin elements.

Panel 1 (plant_fiber): bundle of dry plant fibers tied in the middle, pale green and straw color, one solid chunky shape.
Panel 2 (leather): folded piece of tanned brown leather with rough edge and a few coarse stitches, one solid shape.
Panel 3 (thread): spool/coil of coarse gray-beige thread, compact shape.
Panel 4 (rope): thick coiled rope, brown-beige, thicker than thread.
Panel 5 (rat_pelt): rolled gray-brown rodent pelt, one compact shape, no thin tail/legs.
Panel 6 (scrap_metal): compact pile of 2-3 rusty metal scrap pieces, gray/rust.
Panel 7 (polymer): 2-3 chunks of synthetic polymer, dirty white/blue-gray, smooth facets.
Panel 8 (wood): 2-3 short wooden planks/chips, warm brown, chunky.
Panels 9-16: empty, only flat magenta #FF00FF.

Each object centered, about 70% of its cell, no edge touching. No tiny details that disappear at 32×32.

## Нарезка (только нужные панели)

Минимально (два новых):

```bash
/usr/bin/python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/atlas_basic_materials.png \
  --out client/assets/icons/loot \
  --cols 4 --rows 4 --canvas-w 96 --canvas-h 96 --figure-h 88 \
  --align center --despill-fringe \
  --names plant_fiber,leather
```

Если понравится весь набор и хочешь заменить и старые:

```bash
/usr/bin/python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/atlas_basic_materials.png \
  --out client/assets/icons/loot \
  --cols 4 --rows 4 --canvas-w 96 --canvas-h 96 --figure-h 88 \
  --align center --despill-fringe \
  --names plant_fiber,leather,thread,rope,rat_pelt,scrap_metal,polymer,wood
```

Проверка:

```bash
/usr/bin/python3 - <<'PY'
from PIL import Image
for n in ['plant_fiber','leather','thread','rope','rat_pelt','scrap_metal','polymer','wood']:
    img=Image.open(f'client/assets/icons/loot/{n}.png').convert('RGBA')
    print(n, img.size, 'bbox=', img.getbbox())
PY
```

Примечание: `plant_fiber` и `leather` нельзя прогонять через обычный `--despill`,
только `--despill-fringe` (или без despill), иначе можно потерять тёмные/коричневые
пиксели по тем же правилам, что описаны в `AGENTS.md` (chroma-key trap).
