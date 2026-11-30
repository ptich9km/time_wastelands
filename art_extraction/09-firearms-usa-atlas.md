# Атлас стрелкового оружия США: 36 иконок

Один атлас 6×6 для группировки США (`faction:usa`). Рантайм после нарезки:
`client/assets/icons/equipment/<id>.png`, 32×32. Стиль и сетка совпадают с
советским атласом `07-ussr-rf-firearms-atlas.md`, чтобы все четыре группировки
читались как один набор.

## Список панелей (слева направо, сверху вниз)

| # | id | Оружие |
|---:|---|---|
| 1 | `m1911a1` | M1911A1 |
| 2 | `m9` | M9 Beretta |
| 3 | `m17` | M17 SIG P320 |
| 4 | `m45a1` | M45A1 CQBP |
| 5 | `sw_model10` | Smith & Wesson Model 10 |
| 6 | `colt_python` | Colt Python |
| 7 | `desert_eagle` | Desert Eagle |
| 8 | `mk23` | Mk 23 SOCOM |
| 9 | `thompson` | Thompson M1928A1 |
| 10 | `m3_grease` | M3 Grease Gun |
| 11 | `mac10` | MAC-10 |
| 12 | `ro635` | Colt RO635 |
| 13 | `vector` | Kriss Vector |
| 14 | `m1_garand` | M1 Garand |
| 15 | `m1_carbine` | M1 Carbine |
| 16 | `m14` | M14 |
| 17 | `m16a1` | M16A1 |
| 18 | `m16a4` | M16A4 |
| 19 | `m4a1` | M4A1 |
| 20 | `mk18` | Mk 18 CQBR |
| 21 | `mk12` | Mk 12 SPR |
| 22 | `acr` | Remington ACR |
| 23 | `m14_ebr` | M14 EBR |
| 24 | `m1903a4` | M1903A4 |
| 25 | `m21` | M21 SWS |
| 26 | `m24` | M24 SWS |
| 27 | `m110` | M110 SASS |
| 28 | `m82a1` | Barrett M82A1 |
| 29 | `bar` | M1918A2 BAR |
| 30 | `m60` | M60 |
| 31 | `m249` | M249 SAW |
| 32 | `m240` | M240B |
| 33 | `m2` | M2 Browning |
| 34 | `model1897` | Winchester Model 1897 |
| 35 | `remington870` | Remington 870 |
| 36 | `mossberg590` | Mossberg 590 |

## Промт

```text
ROLE/PURPOSE: production icon atlas for a browser game. ONE PNG sheet only. Not an illustration, not a poster, not a concept sheet, not a collage.

SUBJECT: 36 firearm item icons of the United States arsenal, one complete weapon per cell, in 6 columns and 6 rows. Reading order left to right, then top to bottom.

COMPOSITION PER ICON: every weapon is shown alone in a three-quarter view from the front-left with a slight top-down tilt, lying horizontally in the picture plane with the muzzle pointing right and the grip or stock at the left. Keep this orientation consistent across the whole sheet: it matches the existing item icons and keeps long rifles readable when the cell is cut to 32x32. The whole weapon must sit inside a 300x300 px box around the cell center with at least 20 px of clean magenta on all sides. No hands, no arms, no people, no mounts, no loose parts, no second weapon.

ART DIRECTION: chunky cel-shaded 2D game item icon for a post-apocalyptic wasteland. US palette: olive drab and black parkerized steel, worn flat-dark-earth polymer, walnut on the World War II rifles, brushed chrome on the classic revolvers, scratched military surplus rather than clean showroom. Thick dark outline, light from the upper left, limited palette, broad value blocks.

GAME-SCALE READ: every icon is cut down to 32x32 px. Every feature must survive that size. Minimum detail width at source: 24 px. No thin barrels, no hairline sights, no narrow magazines, no tiny screws, no fragile bipods, no thin trigger guards, no wire stocks, no micro details. Simplify the mechanism into a chunky silhouette; the outline decides recognition.

CLASS READ: pistols read compact and short; submachine guns are stubby with fat magazines; assault rifles have a thick handguard and a box magazine; sniper rifles are long with a broad scope; machine guns are massive with a belt box or drum; shotguns are thick and big-bore. Keep silhouettes clearly different: 1911 slide, Beretta open slide, SIG squared slide, revolver cylinder, Desert Eagle slab, Thompson drum, Grease Gun stamped body, MAC-10 box, Vector angular body, Garand en-bloc clip, M14 box, M16 carry handle, M4 carbine stock, Mk 12 scope, ACR folding stock, BAR box magazine, M60 belt, M249 box, M240 belt, M2 heavy barrel, trench shotgun heat shield, pump shotgun.

FACTION READ: unmistakably US military and civilian icons: no Soviet star, no European national markings, no Chinese characters, no flags, no unit patches, no manufacturer logos. The silhouette and the wear pattern carry the identity.

BACKGROUND: flat solid magenta #FF00FF in every empty area. No floor, no ground plane, no cast shadow, no gradient, no grid lines, no scenery, no frames, no mockup.

EXCLUDE: text, letters, numbers, labels, captions, watermarks, signatures, logos, trademarks, hands, people, extra objects, duplicated panels, blood, gore.

LOCKS: identical light direction, identical outline weight, identical rendering style and identical horizontal orientation across all 36 cells; exactly one weapon per cell; nothing crosses a cell border; no duplicates.

LAYOUT: ONE 2048x2048 PNG. Strict 6 columns x 6 rows. Cell size 341x341 px. Panel centers: x = 171, 512, 853, 1195, 1536, 1877; same y values. Keep every weapon inside a 300x300 px box around its center, leaving at least 20 px of clean magenta on all sides. Object 1 is row 1 column 1; object 36 is row 6 column 6. No extra row, no extra column, no rotation of the whole sheet.

PANEL MAP - internal identification only. Never render these names, letters or numbers in the image, even when a name contains digits.

ROW 1, left to right: M1911A1, broad single-stack grip, short slide and exposed hammer; M9 Beretta, open-top slide and squared grip; M17 SIG P320, compact polymer frame and flat slide; M45A1, modern 1911 with rail and wide grip; Smith & Wesson Model 10, six-shot revolver with fixed cylinder; Colt Python, heavy revolver with vented rib and large cylinder.
ROW 2: Desert Eagle, massive slab-sided pistol with a huge muzzle; Mk 23 SOCOM, long suppressed pistol with a fat suppressor; Thompson M1928A1, drum magazine, finned barrel and wooden stock; M3 Grease Gun, stamped body, short barrel and wire stock; MAC-10, tiny boxy receiver and fat magazine; Colt RO635, AR-pattern SMG with short barrel and straight magazine.
ROW 3: Kriss Vector, angular compact body and long curved magazine; M1 Garand, long wooden stock and en-bloc receiver; M1 Carbine, short wooden stock and small box magazine; M14, long wooden stock and box magazine; M16A1, triangular handguard, carry handle and straight magazine; M16A4, flat-top receiver, quad handguard and curved magazine.
ROW 4: M4A1, collapsible stock and short barrel; Mk 18 CQBR, very short barrel and quad rail; Mk 12 SPR, long free-float handguard and large scope; Remington ACR, folding stock and angular polymer handguard; M14 EBR, heavy chassis, pistol grip and large scope; M1903A4, long bolt-action stock and small scope.
ROW 5: M21 SWS, M14-based wooden stock with a large scope; M24 SWS, bolt-action sniper with a thick barrel and simple stock; M110 SASS, AR-pattern sniper with a long handguard and large scope; Barrett M82A1, massive anti-materiel rifle with a huge muzzle brake and box magazine; M1918A2 BAR, long receiver, box magazine and bipod; M60, broad receiver, long barrel and belt box.
ROW 6: M249 SAW, compact belt-fed machine gun with a box and bipod; M240B, heavy belt-fed machine gun with a long barrel; M2 Browning, massive heavy machine gun with a thick barrel and belt box; Winchester Model 1897, trench shotgun with a heat shield and pump; Remington 870, classic pump shotgun with a thick barrel; Mossberg 590, pump shotgun with a wide forend and heat shield.
```

## Нарезка

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid import/atlas_usa_firearms.png \
  --out client/assets/icons/equipment --cols 6 --rows 6 \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center \
  --names m1911a1,m9,m17,m45a1,sw_model10,colt_python,desert_eagle,mk23,thompson,m3_grease,mac10,ro635,vector,m1_garand,m1_carbine,m14,m16a1,m16a4,m4a1,mk18,mk12,acr,m14_ebr,m1903a4,m21,m24,m110,m82a1,bar,m60,m249,m240,m2,model1897,remington870,mossberg590
```

После нарезки: прописать `iconImage`, тег `faction:usa`, цены/урон по той же
модели, что в `specs/spec-11-weapon-balance.txt`.
