Pins the golden mob variant system end to end.

- Data: battle.json carries a golden block with a bonus loot table; the config falls back for files without it; every elite_candidate mob has an elite config.
- Rolling: golden chance 1.0 makes every mob golden and none elite; chance 0 leaves elite rolls independent; a failed golden roll does not disturb the elite roll.
- applyGolden scales HP/damage never below source values; the participant carries the golden flag and logs it; XP multipliers stack on elites; golden loot always pays scaled tags plus the bonus table; ru/en i18n keys exist.

Fixtures: :memory: DB for sync checks, pure engine helpers, injected RNG; fs-loaded config.
