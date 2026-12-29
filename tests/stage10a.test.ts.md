Pins the v0.10a balance pass: PER-based accuracy, diminishing armor, heal limit and defeat settlement.

- battle.json: per.rangeBonusPerPoint 10, armor diminishing after 50% with factor 0.5, healLimit.startMult 1.2.
- hitChance: PER extends the effective range identically for mobs and players; the sniper example shows the falloff onset.
- armorAbsorb: diminishing values (80 to 65, clamp 80 then 65).
- healLimit caps at 1.2x hpMax and regen is a fifth of hpMax.
- syncAfterBattle defeat: 1 HP, 90% money, start location.

Fixtures: :memory: DB, pure formulas plus a real sync path, fs-loaded config/i18n; no HTTP server.
