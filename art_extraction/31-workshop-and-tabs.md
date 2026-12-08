# 31 — Мастерская: фон экрана и иконки вкладок

## Зачем

Экран мастерской (`client/js/screens/craft.js`) — единственный крупный экран
без арта: список рецептов висит на голом фоне, а вкладки используют чужие
иконки из других наборов (`broken_gear` для «Изготовления»,
`category_medium` для «Улучшений», `nav_perks` для «Обучения»). Два ассета
закрывают это: фон мастерской и собственный набор иконок вкладок.

## Контракт

### 1. Фон мастерской

| Параметр | Значение |
|---|---|
| Исходник | `import/workshop_interior.png` |
| Размер | 1920×1080, без альфы, без рамок |
| Рантайм | `client/assets/craft/workshop_bg.png` |
| Использование | фон `.craft-screen::before`, затемнённый (opacity ≈ 0.35), как у сцены локации |
| Стиль | та же палитра, что у городских сцен (`art_extraction/14-city-interactive-hotspots.md`) |

Отличие от городских сцен: поверх всегда лежит плотный список карточек,
поэтому фон обязан быть **низкоконтрастным в центральной зоне** — никаких
ярких бликов, крупных светлых пятен и мелкого мусора, которые читаются как
элементы интерфейса.

### 2. Иконки вкладок

| Параметр | Значение |
|---|---|
| Исходник | `import/atlas_workshop_tabs.png` |
| Сетка | **2×2**, 3 занятые панели, 1 пустая |
| Размер листа | 1024×1024 (ячейка 512×512) |
| Рантайм | `client/assets/icons/ui/craft_tab_<id>.png`, 32×32 RGBA |
| Фон | плоская маджента `#FF00FF` |
| Стиль | как `23-ui-icon-atlas.md` / `25-panel-icon-atlas.md`: цел-шейдинг, толстый контур |

Порядок панелей:

| # | id | Что изображаем |
|---|---|---|
| 1 | `craft` | молоток и зубчатое колесо (изготовление) |
| 2 | `upgrades` | наковальня и разводной ключ (улучшения) |
| 3 | `training` | раскрытая книга рецептов с шестернёй (обучение) |
| 4 | `reserve` | пустая маджента |

## Промт: фон

```text
A wide 1920x1080 painted game background of a post-apocalyptic workshop interior, 2.5D view, eye level slightly raised, one consistent perspective. Heavy wooden workbench along the left wall with a vice and scattered tools, a tool board with hammers and wrenches on the right, a cold forge with a dead fire, shelves of salvaged parts, canvas sacks, a hand-cranked drill, hanging cables thick enough to read at a glance. Dust in the air, rust and faded olive, warm dirty canvas, muted steel. Dim afternoon light from one high dirty window; the central wall is plain and low-contrast so a UI list stays readable on top of it.

Composition: heavy silhouettes only near the edges; the middle third of the frame (x 0.28-0.72, y 0.18-0.86) stays an uncluttered dark concrete wall with soft grime, no bright highlights, no small objects, no text. No people, no characters. No text, no letters, no numbers, no logos, no signage, no UI, no arrows, no watermark, no baked glow.
```

## Промт: иконки вкладок

```text
ONE 1024x1024 PNG, strict 2x2 UI icon sheet, 512px square cells. Flat magenta #FF00FF background, chunky readable icons, thick dark contour, cel shading, one icon per panel, centered with equal margins, readable at 32x32. No text, no letters, no numbers, no shadows, no grid lines.

1 CRAFT: exactly ONE heavy hammer and exactly ONE chunky gear, the hammer lying diagonally in front of the gear. Steel head, warm wooden handle, amber gear with wide teeth. Both objects fully readable, no overlap of silhouettes beyond the crossing point.
2 UPGRADES: exactly ONE broad anvil and exactly ONE adjustable wrench leaning on it. Dark steel anvil, warning-orange wrench, chunky jaws.
3 TRAINING: exactly ONE open book with two thick pages and one chunky gear resting above the spine. Bone pages, rust cover, amber gear. No letters, no writing lines, no bookmark.
4 RESERVE: pure flat magenta #FF00FF, empty panel, no object.

Palette: soot #1a1614, dark contour #0f0c0a, rust #a4472f, warning orange #e08a2e, faded olive #4f7a3f, bone #e2d2b0, dirty canvas #9c7a4e, muted gold #d4a62a, steel #8a96a3. Each panel needs one clear saturated accent; never a grey wash.
```

## Нарезка и раскладка

> **Сделано (09.12.2026).** Пришли оба ассета.
> - Иконки: лист оказался **2048×2048** (не 1024), сетка та же 2×2 по 1024 px.
>   Команда ниже отработала как есть и дала 26×23 / 26×21 / 26×21 —
>   `--figure-h 28` не участвует, потому что все три фигуры ограничены по
>   ширине (`max_w = 26`). `CHECK PASS: 3 frames`.
> - Фон: 2752×1536 с **впечатанным логотипом Qwen** в правом нижнем углу
>   (поверх станины станка). Кроп его не убирает, поэтому появился
>   `art_extraction/tools/clean_watermark.py`: он маскирует серые
>   малоконтрастные пиксели в углу (`--box 0.855,0.885,1.0,1.0`) и заливает их
>   диффузионным градиентом от границ. Артефакт на тёмном металле не виден,
>   но крупные блестящие детали (банки, блики станка) маска тоже цепляет —
>   поэтому коробка задаётся вручную и проверяется через `--mask-preview`.
> - Рантайм-файл `client/assets/craft/workshop_bg.png` — 1920×1080 RGB без
>   альфы; исходник в `import/` остаётся нетронутым.
>
> Две ловушки CSS, на которые ушло время:
> 1. `cover` на `.craft-screen` (высота = весь список рецептов, ~10 000 px)
>    растягивает картинку по высоте и показывает один размытый кусок тёмной
>    стены — фон «исчезает». Лечится `background-attachment: fixed`: размер и
>    позиция считаются от вьюпорта, а не от высоты контейнера.
> 2. Исходник сам по себе тёмный, поэтому `opacity: 0.3` из таблицы выше
>    читается как пустой фон. Рабочие значения — `opacity: 0.42` +
>    `filter: brightness(1.25)`; при `opacity: 1, brightness: 2` карточки
>    начинают конкурировать с картинкой.
>
> Попутно: вкладка «Обучение» рендерилась в двухколоночную сетку рецептов,
> строке нужно ~530 px, поэтому заголовок сминался (`minmax(0,1fr)` → 0 px), а
> кнопка вылезала за рамку. Вкладка теперь получает класс
> `craft-recipes craft-training-list` (одна колонка), как раньше `Улучшения`.

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/atlas_workshop_tabs.png \
  --out import/workshop_tabs \
  --cols 2 --rows 2 \
  --names craft,upgrades,training \
  --canvas-w 32 --canvas-h 32 \
  --figure-h 28 --align center
```

```bash
python3 art_extraction/tools/sprite_tools.py check import/workshop_tabs --expect 3
mkdir -p client/assets/craft
cp import/workshop_interior.png client/assets/craft/workshop_bg.png
cp import/workshop_tabs/craft.png client/assets/icons/ui/craft_tab_craft.png
cp import/workshop_tabs/upgrades.png client/assets/icons/ui/craft_tab_upgrades.png
cp import/workshop_tabs/training.png client/assets/icons/ui/craft_tab_training.png
```

Четвёртая панель не называется в `--names`: `cut-grid` пропускает хвостовые
безымянные ячейки.

## Подключение

Фон — CSS-слой, а не `<img>`: список рецептов длинный и скроллится, поэтому
картинка должна быть `position: fixed`/`absolute` под контентом и не
участвовать в раскладке.

```css
.craft-screen { position: relative; isolation: isolate; }
.craft-screen::before {
  content: '';
  position: absolute;
  inset: 0;
  background: url('/assets/craft/workshop_bg.png') center / cover no-repeat;
  background-attachment: fixed; /* the container is ~10 000 px tall */
  opacity: 0.42;
  filter: brightness(1.25);     /* the source art is dark */
  pointer-events: none;
  z-index: 0;
}
.craft-screen > * { position: relative; z-index: 1; }
```

Иконки вкладок в `craft.js` (сделано):

```js
tabIcon('/assets/icons/ui/craft_tab_craft.png')
tabIcon('/assets/icons/ui/craft_tab_upgrades.png')
tabIcon('/assets/icons/ui/craft_tab_training.png')
```

`tests/client-workshop-art.test.js` пиннит три иконки (32×32 RGBA), фон
(1920×1080, PNG без альфы) и CSS-слой; `tests/client-screens.test.js`
проверяет пути иконок в DOM и одноколоночный список «Обучения».

Старые пути `broken_gear` / `category_medium` / `nav_perks` заменены: у
`tabIcon` нет `spriteIcon()`-фоллбэка, поэтому PNG в репозитории обязаны
существовать — это и проверяет тест.

## Проверка

1. `check --expect 3` возвращает 0.
2. Иконки читаются на 24×24 (реальный размер вкладки) на тёмном фоне:
   проверено в модалке вкладок на 1440×900.
3. Фон не мешает читать карточки: проверено на 1440×900 с длинным списком
   рецептов и на вкладке «Обучение» (прокрутка до конца — фон держится, потому
   что `background-attachment: fixed`).
4. Затемнение подобрано по факту: `0.42` + `brightness(1.25)`; при `0.3` фон
   не виден, при полной яркости карточки теряют контраст. Если модель
   нарисовала контрастную середину — перегенерировать, а не заливать чёрным.
