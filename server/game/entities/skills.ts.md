# skills.ts

Unified skills (stage 9): weapon skills + armor + medicine + cooking (v0.5-fix TZ/Reborn scale).

## Exports
- `WEAPON_CATEGORIES`, `SKILL_TYPES` (8 rows incl. cooking), `SkillRow`, `SkillView` (cap/percent/need/maxed/bonus/damageBonus — the client must not hardcode battle.json numbers).
- `getWeaponSkillType(category)` — flare trains weapon_light, energy trains weapon_heavy; DB keeps its original rows so old saves need no migration.
- Scale helpers (pure): `skillCap(level, config) = level * pointsPerLevel`, `skillRatio`, `skillUsesForNext(value, config)` — WoW-like curve `1 + floor(value / curveDivisor)`; `skillBonus`, `skillFlatBonus`, `skillArmorBonus`, `skillDamageMultiplier`.
- `getSkill`, `getSkillUses`, `getAllSkills(db)`; `incrementSkill(db, type, uses, config)` — usage-driven growth.
- `getSkillsView(db, level, config)` — full sheet view.
- `COOKING_LEVEL_STEP = 10`, `cookingSkillLevel(value)`, `getSkillArmorBonus`.

## Gotchas
- The cap is absolute (level 1 -> 10, level 10 -> 100); levelling raises the cap and the sheet percentage drops until retrained — by design.
- Skill growth must be gated off in mission battles (`context.missionId`).
