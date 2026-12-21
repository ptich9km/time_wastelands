# Модель брони и урона (сверка с декомпилированным TZ)

Дата сверки: 2026-12-21. Источник в коде: `server/game/battle/formulas.ts`,
`server/game/battle/engine.ts`, константы — `data/config/battle.json`.

## Что есть в клиенте TZ (декомпиляция FFDec, временный `/tmp/opencode/`)

В ActionScript клиента нет формулы поглощения урона бронёй: поиск по
`armor` / `absorb` / `penetration` в скриптах `tz`/`sbtl` не нашёл расчёта.

Найдены только структуры данных и визуализация:

- `com.timezero.game.data.character.influence.sub.ResistanceData` — хранит
  `type` / `value`, без формулы.
- `com.timezero.game.data.character.CharacterSlotsData.getDamageRatio(slot)` —
  доля повреждения слота (`damage / health.max`), то есть визуализация износа
  по зонам, а не поглощение урона бронёй.

Следовательно, для этого проекта исполняемый контракт — серверная реализация
TZ/Rebirth-модели в `formulas.ts`.

## `armorAbsorb()` — процент поглощения

```text
effectiveArmor =
  armorValue
  + armorBonusFlat             // перки (у мобов учитывается через targetArmorFlat)
  + professionBonuses.armorBonusFlat
  + armorSkillBonus            // навык брони, уже масштабированный

if weaponLevel <= 6:
  absorb = effectiveArmor * 50 / 80   // = effectiveArmor * 0.625
else:
  denom = 8 * weaponLevel - (-36)     // = 8 * weaponLevel + 36
  absorb = denom <= 0 ? maxAbsorb : effectiveArmor * 50 / denom

absorb = clamp(absorb, 0, 80)

if absorb > 50:
  absorb = 50 + (absorb - 50) * 0.5   // 80 -> 65

absorb = round(absorb * angleMult, 1e-6)
absorb = clamp(absorb, 0, 80)
```

Константы (`data/config/battle.json`):

```json
"armor": {
  "formulaAbove6": { "mult50": 50, "coef": 8, "offset": -36 },
  "formulaUpTo6": { "cap": 80, "mult50": 50 },
  "maxAbsorb": 80,
  "diminishingAfter": 50,
  "diminishingFactor": 0.5,
  "angleMult": { "front": 1, "side": 0.8, "back": 0.6 }
}
```

`weaponLevel` в движке — это character-gate оружия, а не tier:
`weaponArmorLevel(item) = Math.max(1, item.requirements?.level ?? item.level)`.
Угол атаки считается через `getArmorAngle()` (front/side/back); diminishing
применяется до углового множителя.

## Применение урона

Обычные выстрелы идут через `damageWithPenetration()` (при
`penetrated = false` это эквивалентно `damageAfterArmor()`):

```text
damageAfterArmor = max(round(damage * (1 - absorb / 100)), minDamage)
```

`damage.minDamage` = `0` (с v1.58), поэтому броня может полностью погасить удар.

### Пробитие

- Ролл: `rng() < pen / 100`.
- Не пробило или `absorb > ignoredAbove` (70) → обычный урон по броне.
- `absorb < fullDamageBelow` (40) → полный урон.
- `40 <= absorb <= 70` → линейный переход от полного урона к обычному:
  `ordinary + (baseDamage - ordinary) * (1 - (absorb - 40) / (70 - 40))`.
  На границе `absorb = 40` это ещё полный урон, на `absorb = 70` — уже обычный.
- `absorb > 70` → обычный урон по броне.

Константы: `penetration: { fullDamageBelow: 40, linearFrom: 40, linearTo: 70, ignoredAbove: 70 }`.

### Типы урона (`resolveTypedDamage`, v0.99)

- Физическая часть: `zoneArmorValue` + `armorAbsorb` + `damageWithPenetration`.
- Энергетическая часть: `zoneEnergyArmorValue` + `armorAbsorb` +
  `energyArmorPierce` (у лазеров 25% ER игнорируется).
- Радиационная часть: обходит `armorAbsorb`, режется `radiationResist`
  (clamp 0..100).
- Для смешанного урона пробитие роллится один раз, `minDamage` применяется
  один раз к итоговой сумме (внутри компонентов используется `minDamage = 0`).
