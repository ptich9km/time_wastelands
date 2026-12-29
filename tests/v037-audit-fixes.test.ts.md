Pins four audit fixes across the battle pipeline.

- Aim bonuses cannot push a capped hit chance above `hit.clampMax`.
- Rocket blast inherits the shooter's damage modifiers (doubled neighbour damage at damageMult 2).
- Flat armor comes from the participant being hit - a PvP defender keeps their own perk armor.
- Victory settles ammo exactly once, including legacy states without live round pools.

Fixtures: :memory: DB with real battle-repo rows, pure engine `applyAction`/`shootChance`, fixed RNG, `beforeAll` data load. Regression pins, one per fix.
