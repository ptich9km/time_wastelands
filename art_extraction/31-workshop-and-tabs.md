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
.craft-screen { position: relative; }
.craft-screen::before {
  content: '';
  position: absolute;
  inset: 0;
  background: url('/assets/craft/workshop_bg.png') center / cover no-repeat;
  opacity: 0.35;
  pointer-events: none;
  z-index: 0;
}
.craft-screen > * { position: relative; z-index: 1; }
```

Иконки вкладок в `craft.js`:

```js
tabIcon('/assets/icons/ui/craft_tab_craft.png')
tabIcon('/assets/icons/ui/craft_tab_upgrades.png')
tabIcon('/assets/icons/ui/craft_tab_training.png')
```

Пока PNG нет, остаются текущие `broken_gear` / `category_medium` /
`nav_perks`; `spriteIcon()`-подобного фоллбэка у `tabIcon` нет, поэтому
менять пути только после раскладки файлов.

## Проверка

1. `check --expect 3` возвращает 0.
2. Иконки читаются на 24×24 (реальный размер вкладки) на тёмном фоне.
3. Фон не мешает читать карточки: проверить на 1092×614 и на 1920×1080,
   с длинным списком рецептов и в состоянии «нет рецептов».
4. Затемнение 0.3–0.4 достаточно, чтобы текст не терялся; если модель
   нарисовала контрастную середину — перегенерировать, а не заливать чёрным.
