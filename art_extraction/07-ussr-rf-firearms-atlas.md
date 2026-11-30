# Атлас стрелкового оружия СССР/РФ: 36 иконок

Один атлас 6×6 для новых стволов из `data/items.json`. Рантайм: `client/assets/icons/equipment/<id>.png`, 32×32. Атлас `import/firearms_icons_v0.3.0.png` нарезан, `iconImage` прописан у всех 36 стволов; emoji-фолбэк остаётся только у предметов без PNG. Баланс этих стволов описан в `specs/spec-11-weapon-balance.txt`.

## Список панелей (слева направо, сверху вниз)

| # | id | Оружие |
|---:|---|---|
| 1 | `nagant_1895` | Револьвер Нагана |
| 2 | `tt_pistol` | ТТ |
| 3 | `pm_pistol` | ПМ |
| 4 | `aps_pistol` | АПС Стечкина |
| 5 | `psm_pistol` | ПСМ |
| 6 | `gsh18` | ГШ-18 |
| 7 | `pya` | ПЯ «Грач» |
| 8 | `lebedev_pl15` | Пистолет Лебедева |
| 9 | `ppsh41` | ППШ-41 |
| 10 | `pps43` | ППС-43 |
| 11 | `bizon` | ПП-19 «Бизон» |
| 12 | `pp2000` | ПП-2000 |
| 13 | `sr2m` | СР-2М |
| 14 | `ak47` | АК-47 |
| 15 | `akm` | АКМ |
| 16 | `ak74` | АК-74 |
| 17 | `aks74u` | АКС-74У |
| 18 | `sks` | СКС |
| 19 | `svt40` | СВТ-40 |
| 20 | `an94` | АН-94 |
| 21 | `aek971` | АЕК-971 |
| 22 | `ak12` | АК-12 |
| 23 | `a545` | А-545 |
| 24 | `mosin` | Мосин |
| 25 | `svd` | СВД |
| 26 | `svds` | СВДС |
| 27 | `vss` | ВСС «Винторез» |
| 28 | `osv96` | ОСВ-96 |
| 29 | `rpk` | РПК |
| 30 | `pkm` | ПКМ |
| 31 | `pecheneg` | ПКП «Печенег» |
| 32 | `kord` | «Корд» |
| 33 | `nsv` | НСВ «Утёс» |
| 34 | `toz34` | ТОЗ-34 |
| 35 | `saiga12` | Сайга-12 |
| 36 | `vepr12` | Вепрь-12 |

## Промт

```text
ROLE/PURPOSE: production icon atlas for a browser game. ONE PNG sheet only. Not an illustration, not a poster, not a concept sheet, not a collage.

SUBJECT: 36 firearm item icons, one complete weapon per cell, in 6 columns and 6 rows. Reading order left to right, then top to bottom.

COMPOSITION PER ICON: every weapon is shown alone in a three-quarter view from the front-left with a slight top-down tilt, lying horizontally in the picture plane with the muzzle pointing right and the grip or stock at the left. Keep this orientation consistent across the whole sheet: it matches the existing item icons and keeps long rifles readable when the cell is cut to 32x32. The whole weapon must sit inside a 300x300 px box around the cell center with at least 20 px of clean magenta on all sides. No hands, no arms, no people, no mounts, no loose parts, no second weapon.

ART DIRECTION: chunky cel-shaded 2D game item icon for a post-apocalyptic wasteland, thick dark outline, worn steel and rust-brown palette with muted orange accents and occasional dark wood on stocks and handguards, light from the upper left, limited palette, broad value blocks.

GAME-SCALE READ: every icon is cut down to 32x32 px. Every feature must survive that size. Minimum detail width at source: 24 px. No thin barrels, no hairline sights, no narrow magazines, no tiny screws, no fragile bipods, no thin trigger guards, no wire stocks, no micro details. Simplify the mechanism into a chunky silhouette; the outline decides recognition.

CLASS READ: pistols read compact and short; submachine guns are stubby with fat magazines; assault rifles have a thick handguard and a curved magazine; sniper rifles are long with a broad scope; machine guns are massive with a belt box or drum; shotguns are thick and big-bore. Keep the silhouettes clearly different from each other: revolver cylinder, drum SMG, helical Bizon drum, curved AK magazine, long Mosin stock, SVD scope, fat VSS suppressor, heavy belt box, double-barrel shotgun.

BACKGROUND: flat solid magenta #FF00FF in every empty area. No floor, no ground plane, no cast shadow, no gradient, no grid lines, no scenery, no frames, no mockup.

EXCLUDE: text, letters, numbers, labels, captions, watermarks, signatures, logos, trademarks, hands, people, extra objects, duplicated panels, blood, gore.

LOCKS: identical light direction, identical outline weight, identical rendering style and identical diagonal angle across all 36 cells; exactly one weapon per cell; nothing crosses a cell border; no duplicates.

LAYOUT: ONE 2048x2048 PNG. Strict 6 columns x 6 rows. Cell size 341x341 px. Panel centers: x = 171, 512, 853, 1195, 1536, 1877; same y values. Keep every weapon inside a 300x300 px box around its center, leaving at least 20 px of clean magenta on all sides. Object 1 is row 1 column 1; object 36 is row 6 column 6. No extra row, no extra column, no rotation of the whole sheet.

PANEL MAP - internal identification only. Never render these names, letters or numbers in the image, even when a name contains digits.

ROW 1, left to right: Nagant M1895 revolver, thick seven-shot cylinder and broad grip; TT-33 pistol, flat slide, exposed hammer, rectangular grip; Makarov PM, compact slide and short thick barrel; APS Stechkin, bulky automatic pistol with a wide grip and long magazine; PSM, very small slim pistol with a short slide; GSh-18, modern polymer pistol with a broad slide and chunky sights.
ROW 2: PYa Grach, heavy full-size pistol with a wide frame; Lebedev PL-15, modern pistol with a thick ergonomic grip and squared slide; PPSh-41 submachine gun, large drum magazine ahead of the trigger and a broad wooden stock; PPS-43, folding metal stock and a short thick perforated barrel shroud; PP-19 Bizon, thick helical drum magazine under a compact receiver; PP-2000, very compact SMG with a short body and a wide magazine in the grip.
ROW 3: SR-2M, small SMG with a folded stock and a fat magazine; AK-47, broad wooden stock, curved magazine and a thick gas block; AKM, stamped receiver, curved magazine and a slanted muzzle brake; AK-74, thick barrel, narrow magazine and a long distinctive muzzle brake; AKS-74U, very short carbine with a folding stock and a stubby muzzle; SKS, long wooden stock, fixed box magazine and a broad receiver.
ROW 4: SVT-40, long semi-auto rifle with a wooden stock and a box magazine; AN-94, modern rifle with a wide stock and a thick complex receiver; AEK-971, modern rifle with a broad handguard and a curved magazine; AK-12, modern rifle with a long top rail and a thick polymer handguard; A-545, modern rifle with a heavy handguard and a large curved magazine; Mosin rifle, very long wooden stock, bolt handle and a thick barrel.
ROW 5: SVD Dragunov, long rifle with a broad wooden thumbhole stock and a large scope; SVDS, folding-stock SVD with a broad scope and a short thick barrel; VSS Vintorez, compact suppressed sniper rifle with a fat integral suppressor and a skeleton stock; OSV-96, massive anti-materiel rifle with a very thick barrel and a large muzzle brake; RPK, long squad machine gun with a thick barrel, bipod and a box magazine; PKM, heavy machine gun with a broad receiver, long thick barrel and a belt box.
ROW 6: PKP Pecheneg, heavy machine gun with a thick fixed barrel and a belt box; Kord, very heavy machine gun with a huge receiver and a massive muzzle; NSV Utyos, heavy machine gun with a long thick barrel, broad receiver and a belt box; TOZ-34, break-action double-barrel shotgun with two thick barrels and a broad wooden stock; Saiga-12, box-magazine shotgun with a thick receiver and a short barrel; Vepr-12, heavy box-magazine shotgun with a wide receiver and a thick barrel.
```

## Раскладка и резка

Сетка уже описана в промте; команда режет её по ячейкам. `--align center` центрирует горизонтальный ствол в 32×32, потому что по ширине он упирается в 26 px, а не в высоту.

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid import/atlas12_firearms_ussr_rf.png \
  --out client/assets/icons/equipment --cols 6 --rows 6 \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center \
  --names nagant_1895,tt_pistol,pm_pistol,aps_pistol,psm_pistol,gsh18,pya,lebedev_pl15,ppsh41,pps43,bizon,pp2000,sr2m,ak47,akm,ak74,aks74u,sks,svt40,an94,aek971,ak12,a545,mosin,svd,svds,vss,osv96,rpk,pkm,pecheneg,kord,nsv,toz34,saiga12,vepr12
```

`--align center` is the item-icon mode added for this atlas: horizontal weapons are width-limited when fitted to 32×32, so the default bottom baseline would leave most of the cell empty above the sprite. Character/spawn sheets keep the default `bottom` alignment.


После нарезки:

1. Проверить каждый PNG в 32×32, а не только лист.
2. Прописать `iconImage` для новых предметов: `/assets/icons/equipment/<id>.png`.
3. Не добавлять `import/` в Git; исходник атласа остаётся в `import/`.
