# Атлас стрелкового оружия СССР/РФ: 36 иконок

Один атлас 6×6 для новых стволов из `data/items.json`. Рантайм: `client/assets/icons/equipment/<id>.png`, 32×32. Пока `iconImage` у новых предметов не прописан — игра показывает emoji-фолбэк. После нарезки добавить пути в `data/items.json`.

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
Grid sheet with exactly 36 firearm icons, one per cell, in 6 columns and 6 rows, reading order left to right then top to bottom. Each icon is a single complete firearm seen from a slightly elevated three-quarter side view, muzzle pointing right, no hands, no arms, no people.

1 Nagant M1895 revolver - thick seven-shot cylinder and broad grip; 2 TT-33 pistol - flat slide, exposed hammer, rectangular grip; 3 Makarov PM - compact slide and short thick barrel; 4 APS Stechkin - bulky automatic pistol with a wide grip and long magazine; 5 PSM - very slim small pistol with a short slide; 6 GSh-18 - modern polymer pistol with a broad slide and chunky sights; 7 PYa Grach - heavy full-size pistol with a wide frame; 8 Lebedev PL-15 - modern pistol with a thick ergonomic grip and squared slide; 9 PPSh-41 submachine gun - large drum magazine ahead of the trigger and a broad wooden stock; 10 PPS-43 - folding metal stock and a short perforated barrel shroud; 11 PP-19 Bizon - thick helical drum magazine under a compact receiver; 12 PP-2000 - very compact SMG with a short body and a wide magazine in the grip; 13 SR-2M - small SMG with a folded stock and a fat magazine; 14 AK-47 - broad wooden stock, curved magazine and a thick gas block; 15 AKM - stamped receiver, curved magazine and a slanted muzzle; 16 AK-74 - narrower magazine, long thin-looking but still chunky barrel and a distinctive muzzle brake; 17 AKS-74U - very short carbine with a folding stock and a stubby muzzle; 18 SKS - long wooden stock, fixed box magazine and a broad receiver; 19 SVT-40 - long semi-auto rifle with a wooden stock and a box magazine; 20 AN-94 - modern rifle with a wide stock and a complex thick receiver; 21 AEK-971 - modern rifle with a broad handguard and a curved magazine; 22 AK-12 - modern rifle with a long top rail and a thick polymer handguard; 23 A-545 - modern rifle with a heavy handguard and a large curved magazine; 24 Mosin-Nagant rifle - very long wooden stock, bolt handle and a narrow-but-chunky barrel; 25 SVD Dragunov - long rifle with a broad wooden thumbhole stock and a large scope; 26 SVDS - folding-stock SVD with a broad scope and a short thick barrel; 27 VSS Vintorez - compact suppressed sniper rifle with a fat integral suppressor and a skeleton stock; 28 OSV-96 - massive anti-materiel rifle with a very thick barrel and a large muzzle brake; 29 RPK - long squad machine gun with a thick barrel, bipod and a box magazine; 30 PKM - heavy machine gun with a broad receiver, long barrel and a belt box; 31 PKP Pecheneg - heavy machine gun with a thick fixed barrel and a belt box; 32 Kord - very heavy machine gun with a huge receiver and a massive muzzle; 33 NSV Utyos - heavy machine gun with a long thick barrel, broad receiver and a belt box; 34 TOZ-34 - break-action double-barrel shotgun with two thick barrels and a broad wooden stock; 35 Saiga-12 - box-magazine shotgun with a thick receiver and a short barrel; 36 Vepr-12 - heavy box-magazine shotgun with a wide receiver and a thick barrel.

Style for every icon: chunky cel-shaded 2D game item icon for a post-apocalyptic wasteland, thick dark outline, rust brown and worn steel palette with muted orange accents, light from the upper left, one object per cell, whole weapon fully inside its cell, flat solid magenta #FF00FF background everywhere, no ground, no cast shadow, no scenery, no grid lines, no text, no labels, no numbers, no frames, no hands, no logos, no trademarks. IMPORTANT: no thin barrels, no hairline sights, no tiny screws, no narrow magazines, no fragile bipods; every weapon must read as one chunky mass at 32x32 pixels. Keep the silhouettes clearly different: revolver cylinder, drum SMG, curved AK magazine, long Mosin stock, SVD scope, fat VSS suppressor, heavy machine-gun belt box, double-barrel shotgun.
```

## Раскладка и резка

```text
ONE 2048x2048 PNG. Strict 6 columns x 6 rows. Cell size 341x341 px.
Panel centers: x = 171, 512, 853, 1195, 1536, 1877; same y values.
Keep every weapon inside a 300x300 px box around its center, leaving at least 20 px of clean magenta on all sides.
Object 1 is row 1 column 1; object 36 is row 6 column 6.
No extra row, no extra column, no rotation of the whole sheet.
```

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid import/atlas12_firearms_ussr_rf.png \
  --out client/assets/icons/equipment --cols 6 --rows 6 \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --feet-y 30 \
  --names nagant_1895,tt_pistol,pm_pistol,aps_pistol,psm_pistol,gsh18,pya,lebedev_pl15,ppsh41,pps43,bizon,pp2000,sr2m,ak47,akm,ak74,aks74u,sks,svt40,an94,aek971,ak12,a545,mosin,svd,svds,vss,osv96,rpk,pkm,pecheneg,kord,nsv,toz34,saiga12,vepr12
```

После нарезки:

1. Проверить каждый PNG в 32×32, а не только лист.
2. Прописать `iconImage` для новых предметов: `/assets/icons/equipment/<id>.png`.
3. Не добавлять `import/` в Git; исходник атласа остаётся в `import/`.
