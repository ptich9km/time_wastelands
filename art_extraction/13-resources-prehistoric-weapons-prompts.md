# Ресурсы и доисторическое однозарядное оружие

Два атласа: четыре ресурса и четыре ствола. Стиль и ограничения — как в
`05`–`12`: 2048×2048, плоский magenta `#FF00FF`, толстый контур, читаемость
на 32×32, никаких тонких проводов, игл и подписей.

## 1. Ресурсы — 4 иконки

Файл: `import/resource_icons_v0.3.0.png`.
Рантайм: `client/assets/icons/loot/`.

```text
Grid sheet with exactly 4 wasteland resource icons, one per cell, in 2 columns and 2 rows, reading order left to right then top to bottom. Each icon shows a single chunky pile or bundle, three-quarter top-down view, thick dark outline, readable silhouette, rust/olive/brown/yellow post-apocalyptic palette, flat solid magenta #FF00FF background everywhere, no floor, no cast shadow, no scenery, no text, no labels, no numbers, no hands, no people, no frames.

1 piece of scrap metal: a thick bent steel plate with rivets, torn edges and a few fat bolts, not thin wire; 2 polymer: a bundle of chunky translucent-looking plastic blocks and a fat polymer sheet, rounded edges; 3 wood: a stack of thick dry planks and short branches with visible grain; 4 sulfur: a fat paper bag and a heap of bright yellow sulfur chunks with a couple of thick crystals.

Style: chunky cel-shaded 2D game item icons for a post-apocalyptic wasteland. Minimum detail width 24 px at source. No thin wires, no hairline cracks, no micro text. Everything must survive 32×32. One object per cell, nothing crosses a cell border.

LAYOUT: ONE 2048x2048 PNG. Strict 2 columns x 2 rows. Cell size 1024x1024 px. Panel centers: x = 512, 1536; y = 512, 1536. Keep every object inside an 800x800 px box around its center, leaving at least 80 px of clean magenta on all sides. Object 1 is top-left (scrap metal); object 2 is top-right (polymer); object 3 is bottom-left (wood); object 4 is bottom-right (sulfur). No extra cells.
```

Нарезка:

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid import/resource_icons_v0.3.0.png \
  --out client/assets/icons/loot --cols 2 --rows 2 --canvas-w 32 --canvas-h 32 \
  --figure-h 28 --align center \
  --names scrap_metal,polymer,wood,sulfur
```

## 2. Доисторическое однозарядное оружие — 4 иконки

Файл: `import/prehistoric_weapons_icons_v0.3.0.png`.
Рантайм: `client/assets/icons/equipment/`.
Четыре класса: `light`, `medium`, `heavy`, `sniper`.

```text
Grid sheet with exactly 4 prehistoric one-shot weapon icons, one per cell, in 2 columns and 2 rows, reading order left to right then top to bottom. Each icon shows a single complete weapon, three-quarter side view, muzzle right, no hands, thick dark outline, chunky improvised silhouette made of bone, water pipe, scrap metal, wood and sulfur stains, flat solid magenta #FF00FF background everywhere, no floor, no shadow, no scenery, no text, no labels, no numbers, no frames.

1 Bone Pistol (light class): a short fat bone-and-pipe hand cannon with a wrapped grip, a single thick barrel and a visible external hammer, one-shot; 2 Pipe Carbine (medium class): a long water-pipe barrel, thick wooden stock and scrap receiver, single-shot breech, chunky iron sight; 3 Scrap Hand Cannon (heavy class): a very short massive barrel with a wide muzzle, scrap armor plates, wooden handle and a sulfur charge strapped to the breech; 4 Bone Sniper (sniper class): a long thick bone stock, pipe barrel, big crude scope made from two fat lenses and scrap rings, single-shot breech.

Style: chunky cel-shaded 2D game item icons, post-apocalyptic prehistoric junk tech, not sci-fi. Minimum detail width 24 px at source. No thin barrels, no hairline triggers, no narrow scopes, no micro bolts, no text. Everything must survive 32×32. One object per cell, nothing crosses a cell border.

LAYOUT: ONE 2048x2048 PNG. Strict 2 columns x 2 rows. Cell size 1024x1024 px. Panel centers: x = 512, 1536; y = 512, 1536. Keep every weapon inside an 800x800 px box around its center, leaving at least 80 px of clean magenta on all sides. Object 1 is top-left (bone_pistol); object 2 is top-right (pipe_carbine); object 3 is bottom-left (scrap_hand_cannon); object 4 is bottom-right (bone_sniper). No extra cells.
```

Нарезка:

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid import/prehistoric_weapons_icons_v0.3.0.png \
  --out client/assets/icons/equipment --cols 2 --rows 2 --canvas-w 32 --canvas-h 32 \
  --figure-h 28 --align center \
  --names bone_pistol,pipe_carbine,scrap_hand_cannon,bone_sniper
```

## 3. Игровые параметры

| id | Класс | Урон | Дальность | Пробитие | Магазин | Боеприпас |
|---|---|---|---|---|---|---|
| `bone_pistol` | light | 9–15 | 3 | 12 | 1 | light |
| `pipe_carbine` | medium | 13–22 | 5 | 20 | 1 | medium |
| `scrap_hand_cannon` | heavy | 20–34 | 4 | 28 | 1 | heavy |
| `bone_sniper` | sniper | 22–38 | 8 | 32 | 1 | medium |

Все четыре — `burst: 1`, `charges: 1`, `tags: ['prehistoric','one_shot','improvised']`.
Рецепты стартовые: новичок знает их с первого открытия верстака.
