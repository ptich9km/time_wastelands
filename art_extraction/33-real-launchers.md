# 33 — Реальные гранатомёты (СССР/РФ, США, Европа, Китай)

## Зачем

v0.29 заказал пять вымышленных гранатомётов (`rpg_light`, `rpg_standard`,
`rpg_heavy`, `rocket_lance`, `siege_launcher`). Для стрелкового оружия в игре
уже были реальные модели, а для гранатомётов — нет. v0.36 заменяет их 32
реальными образцами: по восемь на фракцию, от 1944 до 2021 года, на все восемь
тиров тяжёлого оружия.

## Контракт

| Параметр | Значение |
|---|---|
| Листы | `import/atlas_launchers_ussr.png`, `atlas_launchers_usa.png`, `atlas_launchers_europe.png`, `atlas_launchers_china.png` |
| Размер | каждый 2048×2048 |
| Фактическая раскладка | СССР 4×3, США 3×3, Европа 4×3, Китай 4×3 |
| Фон | тёмная маджента (не ровная `#FF00FF`) |
| Рантайм | `client/assets/icons/equipment/<id>.png`, 32×32 RGBA |
| Нарезка | `cut-grid` с фактическими `--cols/--rows`, затем `thicken_icons.py --max-aspect 1.6` |
| Ориентация | модель нарисовала стволы влево; иконки отзеркалены вправо, как у остальных стволов |

## Ростер

Тир = `item.level`, порог = `item.requirements.level`.
Тиры 1–2 — витрина фракционного города (тир 1 реально виден, тир 2 — NPC-сток
обнуляется экономикой v0.31, поэтому дополнительно учится в мастерской).
Тиры 3–8 — одноразовые чертежи за жетоны фронта.

| Тир | Порог | СССР/РФ | США | Европа | Китай |
|---:|---:|---|---|---|---|
| 1 | 6 | РПГ-2 (1949) — `rpg2` | M9A1 «Базука» (1944) — `m9a1` | Carl Gustaf M1 (1946) — `cgm1` | Type 56 (1956) — `type56_rpg` |
| 2 | 8 | РПГ-7 (1961) — `rpg7` | M20 «Супербазука» (1945) — `m20` | Panzerfaust 44 «Lanze» (1963) — `pf44` | Type 69 (1970) — `type69_rpg` |
| 3 | 10 | РПГ-18 «Муха» (1972) — `rpg18` | M72 LAW (1963) — `m72` | Armbrust (1970-е) — `armbrust` | Type 65 (1965) — `type65_rr` |
| 4 | 12 | РПГ-22 «Нетто» (1985) — `rpg22` | M67 (1959) — `m67` | LRAC F1 (1972) — `lracf1` | PF-89 (1989) — `pf89` |
| 5 | 14 | РПГ-26 «Аглень» (1985) — `rpg26` | M202 FLASH (1978) — `m202` | APILAS (1985) — `apilas` | PF-98 (1998) — `pf98` |
| 6 | 16 | РПГ-29 «Вампир» (1989) — `rpg29` | SMAW Mk 153 (1984) — `smaw` | Panzerfaust 3 (1987) — `pf3` | HJ-73 (1979) — `hj73` |
| 7 | 19 | РПГ-30 «Крюк» (2012) — `rpg30` | FGM-148 Javelin (1996) — `javelin` | Eryx (1991) — `eryx` | HJ-8 (1984) — `hj8` |
| 8 | 22 | РПГ-32 «Хашим» (2008) — `rpg32` | M3 MAAWS (1991) — `m3maaws` | NLAW (2009) — `nlaw` | HJ-12 (2021) — `hj12` |

`ammoType: heavy` — осознанная абстракция: отдельного типа «ракета» в игре пока
нет, все гранатомёты используют тяжёлый боезапас. Это отдельный долг, а не
часть арт-заказа.

## Промты

### СССР/РФ → `import/atlas_launchers_ussr.png`

```text
ONE 2048x1536 PNG, strict 4 columns x 3 rows icon sheet, 512x512 cells. Use only the first two rows (8 panels); the third row MUST be pure flat magenta #FF00FF and empty. Flat solid magenta #FF00FF background everywhere. Eight separate Soviet and Russian rocket launchers, one per panel, side view, horizontal, muzzle pointing right, centered in the cell. Each launcher must be 360-430 px wide and 170-220 px tall inside its 512 px cell (about 2:1), with at least 55 px clean margin. Chunky readable silhouettes at 32x32, thick dark contour, clean cel shading, light from the upper-left. No text, no numbers, no markings, no labels, no hands, no people, no cast shadows, no grid lines, no scenery, no watermark.

Panel order, left to right, top to bottom:
1. RPG-2: straight slim tube, small conical warhead at the front, wooden heat guard in the middle, simple iron sight, slightly flared rear.
2. RPG-7: iconic cone warhead, slim tube with a bulged middle, wooden heat shield, two pistol grips, wide flared bell at the rear.
3. RPG-18 Mukha: disposable telescoped tube, rounded front cap, simple folding sight, no wooden parts, rear end cap.
4. RPG-22 Netto: disposable tube, large cone warhead, folding front sight, plain rear cap.
5. RPG-26 Aglen: disposable tube, thicker body, cone warhead, rounded rear, small sight block.
6. RPG-29 Vampir: thick tube, large tandem warhead made of two cones in line, stubby bipod under the front.
7. RPG-30 Kryuk: two parallel tubes, one large main tube and one thin decoy tube above it, tandem cone warhead.
8. RPG-32 Hashim: reusable thick tube, large cone warhead, carrying handle, collapsible shoulder rest.

Palette: soot #1a1614, contour #0f0c0a, steel #8a96a3, rust #a4472f, faded olive #4f7a3f, warning orange #e08a2e, bone #e2d2b0. Soviet/RF accent: dark red-brown furniture. Every launcher must read as one heavy mass; no thin wires, rods, straps, chains or micro bolts.
```

### США → `import/atlas_launchers_usa.png`

```text
ONE 2048x1536 PNG, strict 4 columns x 3 rows icon sheet, 512x512 cells. Use only the first two rows (8 panels); the third row MUST be pure flat magenta #FF00FF and empty. Flat solid magenta #FF00FF background everywhere. Eight separate US rocket launchers and recoilless weapons, one per panel, side view, horizontal, muzzle pointing right, centered. Each weapon must be 360-430 px wide and 170-220 px tall inside its 512 px cell (about 2:1), at least 55 px clean margin. Chunky readable silhouettes at 32x32, thick dark contour, clean cel shading, light from the upper-left. No text, no numbers, no markings, no labels, no hands, no people, no cast shadows, no grid lines, no scenery, no watermark.

Panel order, left to right, top to bottom:
1. M9A1 Bazooka: long smooth tube, small cone warhead, boxy wooden shoulder rest, two grips, open rear venturi.
2. M20 Super Bazooka: bigger diameter tube, large cone warhead, folding bipod, shoulder rest.
3. M72 LAW: telescoped rectangular tube in the extended position, simple flip-up sight, disposable, no cone visible.
4. M67 recoilless rifle: long tube, flared breech and venturi at the rear, shoulder rest, bipod, no cone.
5. M202 FLASH: four thick tubes in a square cluster, boxy frame, shoulder rest, front grips.
6. SMAW Mk 153: thick tube, large cone warhead, distinctive small spotting rifle mounted on top, shoulder rest.
7. FGM-148 Javelin: bulky rectangular CLU sight unit on top of a round launch tube, one compact weapon, no cone.
8. M3 MAAWS: long recoilless tube, rear venturi, shoulder rest, top optical sight, small bipod.

Palette: soot #1a1614, contour #0f0c0a, steel #8a96a3, rust #a4472f, olive drab #5a6b45, warning orange #e08a2e, dirty brass #b08a52. US accent: olive drab. Every weapon must read as one heavy mass; no thin wires, rods, straps, chains or micro bolts.
```

### Европа → `import/atlas_launchers_europe.png`

```text
ONE 2048x1536 PNG, strict 4 columns x 3 rows icon sheet, 512x512 cells. Use only the first two rows (8 panels); the third row MUST be pure flat magenta #FF00FF and empty. Flat solid magenta #FF00FF background everywhere. Eight separate European rocket launchers and recoilless weapons, one per panel, side view, horizontal, muzzle pointing right, centered. Each weapon must be 360-430 px wide and 170-220 px tall inside its 512 px cell (about 2:1), at least 55 px clean margin. Chunky readable silhouettes at 32x32, thick dark contour, clean cel shading, light from the upper-left. No text, no numbers, no markings, no labels, no hands, no people, no cast shadows, no grid lines, no scenery, no watermark.

Panel order, left to right, top to bottom:
1. Carl Gustaf M1: long recoilless tube, flared rear venturi, shoulder rest, simple iron sights, no cone.
2. Panzerfaust 44 Lanze: tube with a large cone warhead, folding sights, shoulder rest.
3. Armbrust: short thick tube, rounded ends, simple sight, disposable.
4. LRAC F1: tube with a cone warhead, folding bipod, shoulder rest.
5. APILAS: very thick tube, large cone warhead, disposable, simple sight.
6. Panzerfaust 3: thick tube, large cone warhead, boxy sight unit, shoulder rest.
7. Eryx: short thick tube, big cone warhead, boxy sight, disposable.
8. NLAW: thick tube, distinctive boxy sight unit on top, soft-launch front cap, disposable.

Palette: soot #1a1614, contour #0f0c0a, steel #8a96a3, rust #a4472f, grey-green #5f6b58, warning orange #e08a2e, dirty brass #b08a52. European accent: grey-green. Every weapon must read as one heavy mass; no thin wires, rods, straps, chains or micro bolts.
```

### Китай → `import/atlas_launchers_china.png`

```text
ONE 2048x1536 PNG, strict 4 columns x 3 rows icon sheet, 512x512 cells. Use only the first two rows (8 panels); the third row MUST be pure flat magenta #FF00FF and empty. Flat solid magenta #FF00FF background everywhere. Eight separate Chinese rocket launchers and anti-tank missile launchers, one per panel, side view, horizontal, muzzle pointing right, centered. Each weapon must be 360-430 px wide and 170-220 px tall inside its 512 px cell (about 2:1), at least 55 px clean margin. Chunky readable silhouettes at 32x32, thick dark contour, clean cel shading, light from the upper-left. No text, no numbers, no markings, no labels, no hands, no people, no cast shadows, no grid lines, no scenery, no watermark.

Panel order, left to right, top to bottom:
1. Type 56 RPG: straight tube, small cone warhead, wooden heat guard, RPG-2 silhouette.
2. Type 69 RPG: RPG-7-like cone warhead, slim tube, wooden heat shield, flared rear.
3. Type 65 recoilless rifle: long tube, flared breech and venturi, bipod, shoulder rest, no cone.
4. PF-89: disposable tube, cone warhead, simple flip sight.
5. PF-98: thick reusable tube, large cone warhead, shoulder rest, boxy sight.
6. HJ-73: anti-tank missile launcher, thick launch tube with a large rectangular launch box, small tripod stub, no cone.
7. HJ-8: anti-tank missile launcher, long tube with a boxy launcher and sight unit, tripod stub, no cone.
8. HJ-12: modern anti-tank missile launcher, rectangular CLU sight plus round tube, compact, soft-launch, no cone.

Palette: soot #1a1614, contour #0f0c0a, steel #8a96a3, rust #a4472f, blue-green #4f6f66, warning orange #e08a2e, dirty brass #b08a52. Chinese accent: blue-green. Every weapon must read as one heavy mass; no thin wires, rods, straps, chains or micro bolts.
```

## Что фактически пришло (09.12.2026)

- Все четыре листа — 2048×2048, а не 2048×1536. Раскладка:
  - СССР — 4 колонки × 2 ряда, резать `--cols 4 --rows 3`;
  - США — **3×3**, резать `--cols 3 --rows 3` (8 фигур: 3+3+2);
  - Европа — 4×2, резать `--cols 4 --rows 3`;
  - Китай — 4×2, резать `--cols 4 --rows 3`.
- Фон тёмно-маджентовый, не `#FF00FF`; `cut-grid` берёт медиану углов, поэтому
  работает, но `--despill` обязателен.
- Стволы нарисованы **влево**; после нарезки иконки отзеркалены вправо.
- Пропорции снова 4–6.5:1, поэтому `thicken_icons.py --max-aspect 1.6`
  растягивает фигуры до 26×16. Без него `m9a1` выходит 26×4 — полоска.
  Правильный следующий заказ должен просить **1.6:1**, а не 2:1.

## Нарезка

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/atlas_launchers_ussr.png --out client/assets/icons/equipment \
  --cols 4 --rows 3 \
  --names rpg2,rpg7,rpg18,rpg22,rpg26,rpg29,rpg30,rpg32 \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill

python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/atlas_launchers_usa.png --out client/assets/icons/equipment \
  --cols 3 --rows 3 \
  --names m9a1,m20,m72,m67,m202,smaw,javelin,m3maaws \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill

python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/atlas_launchers_europe.png --out client/assets/icons/equipment \
  --cols 4 --rows 3 \
  --names cgm1,pf44,armbrust,lracf1,apilas,pf3,eryx,nlaw \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill

python3 art_extraction/tools/sprite_tools.py cut-grid \
  import/atlas_launchers_china.png --out client/assets/icons/equipment \
  --cols 4 --rows 3 \
  --names type56_rpg,type69_rpg,type65_rr,pf89,pf98,hj73,hj8,hj12 \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center --despill

python3 art_extraction/tools/thicken_icons.py \
  --dir client/assets/icons/equipment --max-aspect 1.6 \
  --only rpg2,rpg7,rpg18,rpg22,rpg26,rpg29,rpg30,rpg32,m9a1,m20,m72,m67,m202,smaw,javelin,m3maaws,cgm1,pf44,armbrust,lracf1,apilas,pf3,eryx,nlaw,type56_rpg,type69_rpg,type65_rr,pf89,pf98,hj73,hj8,hj12
```

Отзеркалить (модель рисует влево, остальные стволы в игре смотрят вправо):

```bash
python3 - <<'EOF'
from pathlib import Path
from PIL import Image
ids = "rpg2 rpg7 rpg18 rpg22 rpg26 rpg29 rpg30 rpg32 m9a1 m20 m72 m67 m202 smaw javelin m3maaws cgm1 pf44 armbrust lracf1 apilas pf3 eryx nlaw type56_rpg type69_rpg type65_rr pf89 pf98 hj73 hj8 hj12".split()
for name in ids:
    path = Path("client/assets/icons/equipment") / f"{name}.png"
    Image.open(path).transpose(Image.FLIP_LEFT_RIGHT).save(path)
EOF
```

Проверка идёт по конкретным файлам, а не по всей папке `equipment`: тест
`tests/v036-real-launchers.test.ts` проверяет 32×32 и минимальную толщину
фигуры для всех 32 моделей.

## Данные

- `scripts/add-real-launchers.py` (идемпотентный): удаляет пять вымышленных
  моделей, добавляет 32 реальных предмета, i18n, сток тиров 1–2 и рецепты
  тира 2 в мастерской (NPC-витрина v0.31 обнуляет всё выше тира 1).
- `scripts/add-faction-blueprints.py` после него добавляет 24 одноразовых
  чертежа тиров 3–8 (жетоны 3/5/8/12/18/25, репутация 0/10/20/35/50/70).
- Абстракция: `ammoType: heavy` — отдельного `ammo_rocket` пока нет.
- Тесты: `tests/v036-real-launchers.test.ts` (ростер, пороги, иконки, витрина,
  чертежи), `tests/v028-level-stretch.test.ts` (тяжёлая лестница теперь
  начинается с 6), `tests/v05-*` (44 ствола на фракцию).
