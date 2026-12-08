# Backpack atlas v0.23

Исходник: `import/atlas_backpacks.png` (2048×2048, 4×4, 512 px cells).
Фон не чистый `#FF00FF`, а плотный розово-малиновый (≈`#CA346F`), поэтому
`cut-grid` использует медиану угла, а не фиксированный ключ. В нижнем ряду
листа остаётся водяной знак Qwen; он не попадает в нарезанные панели.

Рантайм: `client/assets/icons/equipment/<id>.png` (32×32).
Промежуточная нарезка: `import/backpack_icons/`.

## Панели

| # | id | Что на панели |
|---|---|---|
| 1 | `duffel_bag` | скатанный брезентовый вещмешок |
| 2 | `canvas_backpack` | базовый рюкзак с клапаном и боковым карманом |
| 3 | `hero_pack_zubr` | тяжёлый рюкзак с кошмой и мехом |
| 4 | `reserve_frame` | рюкзак с внешним каркасом (резерв) |
| 5 | `tactical_backpack` | MOLLE-рюкзак с нашитыми подсумками |
| 6 | `assault_backpack` | большой штурмовой рюкзак с рацией |
| 7 | `reserve_bedroll` | рюкзак с горизонтальной кошмой (резерв) |
| 8 | `hero_pack_struna` | простой именной рюкзак разведчика |
| 9 | `hero_pack_platon` | именной рюкзак с планшетом/картой |
| 10 | `hero_pack_givi` | именной медицинский рюкзак |
| 11 | `hero_pack_motorola` | именной рюкзак связиста с антенной |
| 12 | `reserve_map` | рюкзак с картой и флягой (резерв) |

Панели 4, 7 и 12 нарезаны, но в рантайм не скопированы: это резерв на
следующие уровни.

## Нарезка

```bash
python3 art_extraction/tools/sprite_tools.py cut-grid import/atlas_backpacks.png \
  --out import/backpack_icons --cols 4 --rows 4 \
  --canvas-w 32 --canvas-h 32 --figure-h 28 --align center \
  --names duffel_bag,canvas_backpack,hero_pack_zubr,reserve_frame,tactical_backpack,assault_backpack,reserve_bedroll,hero_pack_struna,hero_pack_platon,hero_pack_givi,hero_pack_motorola,reserve_map
```

```bash
cp import/backpack_icons/{duffel_bag,canvas_backpack,tactical_backpack,assault_backpack,hero_pack_struna,hero_pack_platon,hero_pack_givi,hero_pack_motorola,hero_pack_zubr}.png client/assets/icons/equipment/
```

## Нити и верёвка

Атлас не содержал панелей для `thread` и `rope`. Временные 32×32 иконки
сгенерированы процедурно в `client/assets/icons/loot/thread.png` и
`client/assets/icons/loot/rope.png` (катушка и моток). Замена заказана в
`30-textile-profession-icons.md`: один лист 4×2, где к нитям и верёвке
добавлены три недостающие иконки профессий (`stalker`, `trader`,
`scavenger`).
