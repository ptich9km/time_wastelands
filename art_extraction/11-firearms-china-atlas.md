# Атлас стрелкового оружия Китая: 36 иконок

Один атлас 6×6 для китайской группировки (`faction:china`). Рантайм:
`client/assets/icons/equipment/<id>.png`, 32×32; стиль и сетка как у остальных
фракционных атласов. Китайский набор намеренно включает и клоны советских
образцов, и современные QBZ — силуэты должны различаться, а не выглядеть как
один АК.

## Список панелей (слева направо, сверху вниз)

| # | id | Оружие |
|---:|---|---|
| 1 | `type54` | Type 54 |
| 2 | `type59` | Type 59 |
| 3 | `type64_pistol` | Type 64 (пистолет) |
| 4 | `type77` | Type 77 |
| 5 | `qsz92` | QSZ-92 (5.8) |
| 6 | `qsz92g` | QSZ-92G (9 мм) |
| 7 | `type80` | Type 80 |
| 8 | `np22` | Norinco NP22 |
| 9 | `type64_smg` | Type 64 (ПП) |
| 10 | `type79_smg` | Type 79 |
| 11 | `type85_smg` | Type 85 |
| 12 | `type05` | Type 05 |
| 13 | `csls2` | CS/LS2 |
| 14 | `type56` | Type 56 |
| 15 | `type56_1` | Type 56-1 |
| 16 | `type56_2` | Type 56-2 |
| 17 | `type63` | Type 63 |
| 18 | `type81` | Type 81 |
| 19 | `qbz95` | QBZ-95 |
| 20 | `qbz95_1` | QBZ-95-1 |
| 21 | `qbz03` | QBZ-03 |
| 22 | `qbz191` | QBZ-191 |
| 23 | `type97` | Type 97 |
| 24 | `type79_sniper` | Type 79 |
| 25 | `type85_sniper` | Type 85 |
| 26 | `qbu88` | QBU-88 |
| 27 | `qbu10` | QBU-10 |
| 28 | `cslr4` | CS/LR4 |
| 29 | `type53` | Type 53 |
| 30 | `type56_lmg` | Type 56 LMG |
| 31 | `type67` | Type 67 |
| 32 | `type80_mg` | Type 80 |
| 33 | `qjy88` | QJY-88 |
| 34 | `norinco982` | Norinco 982 |
| 35 | `hp9` | Norinco HP9-1 |
| 36 | `type97_2` | Type 97-2 |

## Промт

```text
ROLE/PURPOSE: production icon atlas for a browser game. ONE PNG sheet only. Not an illustration, not a poster, not a concept sheet, not a collage.

SUBJECT: 36 firearm item icons of the Chinese arsenal, one complete weapon per cell, in 6 columns and 6 rows. Reading order left to right, then top to bottom.

COMPOSITION PER ICON: every weapon is shown alone in a three-quarter view from the front-left with a slight top-down tilt, lying horizontally in the picture plane with the muzzle pointing right and the grip or stock at the left. Keep this orientation consistent across the whole sheet: it matches the existing item icons and keeps long rifles readable when the cell is cut to 32x32. The whole weapon must sit inside a 300x300 px box around the cell center with at least 20 px of clean magenta on all sides. No hands, no arms, no people, no mounts, no loose parts, no second weapon.

ART DIRECTION: chunky cel-shaded 2D game item icon for a post-apocalyptic wasteland. Chinese palette: dark green and black steel, worn blue, reddish-brown bakelite, pale wood on the Type 56 family, flat dark earth on modern QBZ polymer; PLA surplus with scratches and handling wear. Thick dark outline, light from the upper left, limited palette, broad value blocks.

GAME-SCALE READ: every icon is cut down to 32x32 px. Every feature must survive that size. Minimum detail width at source: 24 px. No thin barrels, no hairline sights, no narrow magazines, no tiny screws, no fragile bipods, no thin trigger guards, no wire stocks, no micro details. Simplify the mechanism into a chunky silhouette; the outline decides recognition.

CLASS READ: pistols read compact and short; submachine guns are stubby with fat magazines; assault rifles have a thick handguard and a box magazine; sniper rifles are long with a broad scope; machine guns are massive with a belt box or drum; shotguns are thick and big-bore. Keep silhouettes clearly different: Type 54 large hammer and Tokarev slide, Type 59 Makarov frame, Type 64 small suppressed pistol, Type 77 compact frame, QSZ-92 polymer frame, Type 80 machine pistol with long magazine, NP22 SIG-pattern slide, Type 64 suppressed SMG, Type 79 straight magazine, Type 85 compact body, Type 05 bullpup SMG, CS/LS2 angular body, Type 56 milled receiver and spike bayonet lug, Type 56-1 folding stock, Type 56-2 side-folding stock, Type 63 long rifle, Type 81 wide handguard, QBZ-95 bullpup shell, QBZ-95-1 carry handle, QBZ-03 conventional layout, QBZ-191 flat-top receiver, Type 97 export body, Type 79 SVD-pattern scope, Type 85 long sniper, QBU-88 bullpup sniper, QBU-10 huge muzzle brake, CS/LR4 bolt-action, Type 53 heavy receiver, Type 56 LMG long barrel and drum, Type 67 belt box, Type 80 heavy receiver, QJY-88 compact belt gun, Norinco 982 pump shotgun, HP9-1 box-fed shotgun, Type 97-2 thick receiver.

FACTION READ: unmistakably Chinese: no Soviet star, no US flag, no European national markings, no flags, no unit patches, no manufacturer logos, no Chinese characters. The mix of Type 56 wood, bakelite and modern QBZ polymer carries the identity.

BACKGROUND: flat solid magenta #FF00FF in every empty area. No floor, no ground plane, no cast shadow, no gradient, no grid lines, no scenery, no frames, no mockup.

EXCLUDE: text, letters, numbers, labels, captions, watermarks, signatures, logos, trademarks, hands, people, extra objects, duplicated panels, blood, gore.

LOCKS: identical light direction, identical outline weight, identical rendering style and identical horizontal orientation across all 36 cells; exactly one weapon per cell; nothing crosses a cell border; no duplicates.

LAYOUT: ONE 2048x2048 PNG. Strict 6 columns x 6 rows. Cell size 341x341 px. Panel centers: x = 171, 512, 853, 1195, 1536, 1877; same y values. Keep every weapon inside a 300x300 px box around its center, leaving at least 20 px of clean magenta on all sides. Object 1 is row 1 column 1; object 36 is row 6 column 6. No extra row, no extra column, no rotation of the whole sheet.

PANEL MAP - internal identification only. Never render these names, letters or numbers in the image, even when a name contains digits.

ROW 1, left to right: Type 54, Tokarev-pattern slide and large hammer; Type 59, Makarov-pattern frame and short slide; Type 64 pistol, small suppressed barrel and compact frame; Type 77, compact service pistol with a short slide; QSZ-92, polymer frame and squared slide; QSZ-92G, same body with a wider 9mm barrel and magazine.
ROW 2: Type 80, machine pistol with a long magazine and select-fire body; Norinco NP22, SIG-pattern slide and wide grip; Type 64 SMG, long integrated suppressor and side magazine; Type 79 SMG, straight magazine and compact receiver; Type 85 SMG, short body and folding stock; Type 05, bullpup shell and top-mounted magazine.
ROW 3: CS/LS2, angular compact body and long magazine; Type 56, milled receiver, wooden stock and curved magazine; Type 56-1, under-folding stock and same receiver; Type 56-2, side-folding stock and stamped receiver; Type 63, long wooden stock and box magazine; Type 81, wide wooden handguard and curved magazine.
ROW 4: QBZ-95, bullpup shell and large carry handle; QBZ-95-1, bullpup shell with a flatter top rail; QBZ-03, conventional layout with a long handguard; QBZ-191, flat-top receiver and modern handguard; Type 97, export bullpup with a wide body; Type 79 sniper, long SVD-pattern rifle and large scope.
ROW 5: Type 85 sniper, long wooden stock and large scope; QBU-88, bullpup sniper with a long barrel and scope; QBU-10, massive anti-materiel rifle with a huge muzzle brake; CS/LR4, bolt-action sniper with a heavy stock and large scope; Type 53, heavy machine gun with a broad receiver and long barrel; Type 56 LMG, long barrel, drum magazine and bipod.
ROW 6: Type 67, belt-fed machine gun with a broad receiver; Type 80, heavy machine gun with a long barrel and belt box; QJY-88, compact belt-fed body and box; Norinco 982, pump shotgun with a thick barrel; HP9-1, box-fed shotgun with a wide receiver; Type 97-2, thick shotgun receiver and short barrel.
```

## Нарезка

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid import/atlas_china_firearms.png \
  --out client/assets/icons/equipment --cols 6 --rows 6 \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center \
  --names type54,type59,type64_pistol,type77,qsz92,qsz92g,type80,np22,type64_smg,type79_smg,type85_smg,type05,csls2,type56,type56_1,type56_2,type63,type81,qbz95,qbz95_1,qbz03,qbz191,type97,type79_sniper,type85_sniper,qbu88,qbu10,cslr4,type53,type56_lmg,type67,type80_mg,qjy88,norinco982,hp9,type97_2
```

После нарезки: `iconImage`, тег `faction:china`, цены/урон по модели из
`specs/spec-11-weapon-balance.txt`.
