# Атлас стрелкового оружия Европы: 36 иконок

Один атлас 6×6 для европейской группировки (`faction:europe`): смесь британских,
немецких, французских, итальянских, бельгийских, австрийских, чешских и швейцарских
образцов. Рантайм: `client/assets/icons/equipment/<id>.png`, 32×32; стиль и сетка
как у советского и американского атласов.

## Список панелей (слева направо, сверху вниз)

| # | id | Оружие |
|---:|---|---|
| 1 | `luger_p08` | Luger P08 |
| 2 | `p38` | Walther P38 |
| 3 | `ppk` | Walther PPK |
| 4 | `hi_power` | Browning Hi-Power |
| 5 | `cz75` | CZ 75 |
| 6 | `glock17` | Glock 17 |
| 7 | `m92fs` | Beretta 92FS |
| 8 | `p226` | SIG P226 |
| 9 | `mp40` | MP 40 |
| 10 | `sten` | Sten Mk II |
| 11 | `mp5` | HK MP5 |
| 12 | `scorpion_evo` | CZ Scorpion Evo 3 |
| 13 | `p90` | FN P90 |
| 14 | `kar98k` | Kar98k |
| 15 | `lee_enfield` | Lee-Enfield No.4 |
| 16 | `stg44` | StG 44 |
| 17 | `fn_fal` | FN FAL |
| 18 | `g3` | HK G3 |
| 19 | `famas` | FAMAS |
| 20 | `aug` | Steyr AUG |
| 21 | `sg550` | SIG SG 550 |
| 22 | `hk416` | HK416 |
| 23 | `bren2` | CZ Bren 2 |
| 24 | `lee_enfield_t` | Lee-Enfield No.4 (T) |
| 25 | `fr_f2` | FR F2 |
| 26 | `psg1` | HK PSG-1 |
| 27 | `trg42` | Sako TRG-42 |
| 28 | `awm` | Accuracy International AWM |
| 29 | `mg42` | MG 42 |
| 30 | `mg3` | MG 3 |
| 31 | `fn_mag` | FN MAG |
| 32 | `minimi` | FN Minimi |
| 33 | `ameli` | CETME Ameli |
| 34 | `auto5` | Browning Auto-5 |
| 35 | `spas12` | Franchi SPAS-12 |
| 36 | `m4_benelli` | Benelli M4 |

## Промт

```text
ROLE/PURPOSE: production icon atlas for a browser game. ONE PNG sheet only. Not an illustration, not a poster, not a concept sheet, not a collage.

SUBJECT: 36 firearm item icons of European armies, one complete weapon per cell, in 6 columns and 6 rows. Reading order left to right, then top to bottom.

COMPOSITION PER ICON: every weapon is shown alone in a three-quarter view from the front-left with a slight top-down tilt, lying horizontally in the picture plane with the muzzle pointing right and the grip or stock at the left. Keep this orientation consistent across the whole sheet: it matches the existing item icons and keeps long rifles readable when the cell is cut to 32x32. The whole weapon must sit inside a 300x300 px box around the cell center with at least 20 px of clean magenta on all sides. No hands, no arms, no people, no mounts, no loose parts, no second weapon.

ART DIRECTION: chunky cel-shaded 2D game item icon for a post-apocalyptic wasteland. European palette: blued steel, phosphate, worn walnut, olive green, tan and black polymer; mixed 20th-century and modern military surplus, scratches and handling wear, no clean showroom finish. Thick dark outline, light from the upper left, limited palette, broad value blocks.

GAME-SCALE READ: every icon is cut down to 32x32 px. Every feature must survive that size. Minimum detail width at source: 24 px. No thin barrels, no hairline sights, no narrow magazines, no tiny screws, no fragile bipods, no thin trigger guards, no wire stocks, no micro details. Simplify the mechanism into a chunky silhouette; the outline decides recognition.

CLASS READ: pistols read compact and short; submachine guns are stubby with fat magazines; assault rifles have a thick handguard and a box magazine; sniper rifles are long with a broad scope; machine guns are massive with a belt box or drum; shotguns are thick and big-bore. Keep silhouettes clearly different: Luger toggle, P38 open slide, PPK small frame, Hi-Power wide grip, CZ 75 stepped slide, Glock square polymer frame, Beretta open slide, SIG squared slide, MP40 straight magazine, Sten side magazine, MP5 curved magazine, Scorpion angular body, P90 bullpup shell, Kar98k bolt, Lee-Enfield short stock, StG 44 stamped body, FAL long magazine, G3 roller receiver, FAMAS bullpup carry handle, AUG bullpup body, SG 550 transparent magazine, HK416 quad rail, Bren 2 modern body, MG42 perforated shroud, MG3 long belt, FN MAG belt box, Minimi compact belt, Ameli drum, Auto-5 humpback receiver, SPAS-12 angular shell, Benelli M4 thick receiver.

FACTION READ: unmistakably European: no Soviet star, no US flag, no Chinese characters, no national flags, no unit patches, no manufacturer logos. The mix of walnut, blued steel and modern polymer carries the identity.

BACKGROUND: flat solid magenta #FF00FF in every empty area. No floor, no ground plane, no cast shadow, no gradient, no grid lines, no scenery, no frames, no mockup.

EXCLUDE: text, letters, numbers, labels, captions, watermarks, signatures, logos, trademarks, hands, people, extra objects, duplicated panels, blood, gore.

LOCKS: identical light direction, identical outline weight, identical rendering style and identical horizontal orientation across all 36 cells; exactly one weapon per cell; nothing crosses a cell border; no duplicates.

LAYOUT: ONE 2048x2048 PNG. Strict 6 columns x 6 rows. Cell size 341x341 px. Panel centers: x = 171, 512, 853, 1195, 1536, 1877; same y values. Keep every weapon inside a 300x300 px box around its center, leaving at least 20 px of clean magenta on all sides. Object 1 is row 1 column 1; object 36 is row 6 column 6. No extra row, no extra column, no rotation of the whole sheet.

PANEL MAP - internal identification only. Never render these names, letters or numbers in the image, even when a name contains digits.

ROW 1, left to right: Luger P08, long toggle action and steep grip; Walther P38, open slide and exposed barrel; Walther PPK, small compact frame and short slide; Browning Hi-Power, wide grip and high-capacity magazine; CZ 75, stepped slide and squared frame; Glock 17, boxy polymer frame and flat slide.
ROW 2: Beretta 92FS, open-top slide and broad grip; SIG P226, squared slide and wide frame; MP 40, straight magazine and folding stock; Sten Mk II, side-mounted magazine and plain tube receiver; HK MP5, curved magazine and broad handguard; CZ Scorpion Evo 3, angular polymer body and long magazine.
ROW 3: FN P90, bullpup shell and top-mounted magazine; Kar98k, long bolt-action stock and turned bolt; Lee-Enfield No.4, short wooden stock and box magazine; StG 44, stamped receiver and long curved magazine; FN FAL, long receiver and curved magazine; HK G3, roller-delayed receiver and straight magazine.
ROW 4: FAMAS, bullpup body and large carry handle; Steyr AUG, bullpup body and large scope; SIG SG 550, transparent magazine and side-folding stock; HK416, quad rail and collapsible stock; CZ Bren 2, modern angular body and curved magazine; Lee-Enfield No.4 (T), wooden sniper stock and large scope.
ROW 5: FR F2, bolt-action sniper with a thick barrel and large scope; HK PSG-1, long heavy barrel and massive scope; Sako TRG-42, angular stock and large muzzle brake; Accuracy International AWM, long bolt-action and huge scope; MG 42, perforated barrel shroud and belt box; MG 3, long barrel, belt box and bipod.
ROW 6: FN MAG, broad receiver, belt box and bipod; FN Minimi, compact belt-fed body and box; CETME Ameli, compact drum-fed machine gun; Browning Auto-5, humpback receiver and long barrel; Franchi SPAS-12, angular shell and thick barrel; Benelli M4, thick receiver and short barrel.
```

## Нарезка

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid import/atlas_europe_firearms.png \
  --out client/assets/icons/equipment --cols 6 --rows 6 \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center \
  --names luger_p08,p38,ppk,hi_power,cz75,glock17,m92fs,p226,mp40,sten,mp5,scorpion_evo,p90,kar98k,lee_enfield,stg44,fn_fal,g3,famas,aug,sg550,hk416,bren2,lee_enfield_t,fr_f2,psg1,trg42,awm,mg42,mg3,fn_mag,minimi,ameli,auto5,spas12,m4_benelli
```

После нарезки: `iconImage`, тег `faction:europe`, цены/урон по модели из
`specs/spec-11-weapon-balance.txt` (те же формулы, другие реальные E/RPM/Reff).
