Pins items.json, shops.json stock and mob loot for the C5 content wave.

- 1304 items with unique ids; new weapons/armors/consumables/ammo/misc have valid categories, slots, zones and level requirements; prices rise with level; 30 legacy items unchanged.
- Shops stock only existing items and, from v1.51, only resources/ingredients; no duplicate ids.
- Mob loot references real items with the specified chances (hitech_vest, combat_shotgun, rare_crystal...); existing loot not removed; i18n parity.

Fixtures: pure data/fs suite via loader + crossValidate.
