# battle_config.ts

Zod schemas for data/config/battle.json — every tunable battle
number lives here, not in code constants (tests pin them to this
file). One big `BattleConfigSchema` composes sub-schemas: hit
(clamps, zone/position mods, point blank), per (range per PER),
damage (crit), armor (two formulas, angle multipliers, diminishing
returns), skills (weapon skill is relative to a level-scaled cap;
armor/medicine keep an absolute curve), penetration, distance, xp,
healLimit, burst, itemCondition (wear/repair/upgrades, v1.86
`materialBands` per character-gate), apCosts (the authoritative AP
table — the engine must never hardcode its own), ai profiles
(including v1.93 `guard`), spawn (pack bands, elite, golden with
`bonusLoot`), specialWeapons, shotgun, gauss, energyFamilies,
machineGun.

Exports: all `*ConfigSchema` types plus
`spawnConfigGolden(config)` — runtime fallback
(`DEFAULT_SPAWN_GOLDEN`) for configs/test fixtures without a
`golden` block.

Many ranges are pinned by `refine`s (clampMin <= clampMax,
linearFrom < linearTo, energy forced reload after overheat, etc.).

v1.99.6: `SpawnConfigSchema.eliteZoneDrop` — optional LootEntry rolled per
defeated elite inside an eliteZone location (radium: weight 55, qty 1-2).
