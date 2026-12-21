# 61 — Голографический барьер и плиты брони (v1.70)

## Что добавлено

- **Голографический барьер:** предмет `hologram_barrier` (метаемый, 20 жетонов, рецепт из 1 металлолома и 1 полимера) и препятствие `holo_barrier` на 3 раунда. Иконка предмета 96×96 RGBA: `client/assets/icons/equipment/hologram_barrier.png`; спрайт препятствия 48×48 RGBA: `client/assets/obstacles/holo_barrier.png` — тёмная база-проектор с бирюзовой голограммой и гексагональной решёткой.
- **Плиты брони (щитки жилета):** три материала — асбест (физический урон), титан (лазер/плазма), свинец (заражение и радиация). Иконки 96×96 RGBA в `client/assets/icons/plates/asbestos.png`, `titanium.png`, `lead.png`.
- **Доп. иконки слотов улучшений:** `battery`, `lens`, `accelerator`, `accumulator` × качества I–III в `client/assets/icons/upgrades/` (96×96 RGBA).

## Скрипты

```bash
python3 scripts/gen-hologram-barrier-art.py
python3 scripts/gen-armor-plate-art.py
python3 scripts/gen-notebook-blueprints.py  # после добавления рецепта/иконки
```

Оба скрипта процедурные, детерминированные и рисуют в 4× с последующим Lanczos-уменьшением; `import/` не требуется. Если позже появятся рисованные атласы, сохраняйте те же имена файлов и размеры.

## Контракт в коде

- `server/game/items/upgrades.ts` — семейства оружия и слоты улучшений;
- `server/game/items/armor-plates.ts` — кодирование/декодирование плит и бонусы;
- `server/game/battle/los.ts` / `client/js/battle/hex.js` — `hasProjectilePath`;
- `client/js/screens/craft.js` — схема улучшений оружия и щитков брони.
