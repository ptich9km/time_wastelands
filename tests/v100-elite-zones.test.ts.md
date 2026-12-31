# v100-elite-zones.test.ts

Pins the v1.99.6 elite group zones and the radium material.

- Four elite zones (svarog_depths/contamination_zone/spore_nest/forbidden_vault): eliteZone flag, levelRange [12,16], bidirectional connection to the faction top mine, sector assignment, spawn tables only with mobs fitting 12-16.
- rollEncounter in an eliteZone forces isElite on every member and never rolls golden (even with goldenBonus 1).
- applyElite doubles HP/damage for mobs without an elite block.
- Radium: item exists, never appears in any mob loot table (elite zones are the only source), spawn.eliteZoneDrop configured, collectLoot rolls it only for elite members with the drop passed.
- All 13 Integral lab energy weapon recipes consume radium.
