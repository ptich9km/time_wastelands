Pins weapon upgrade families, projectile paths, the holo barrier and torso armor plates.

- Families: weapons classify into melee/launcher/laser/plasma/firearm; only family-valid upgrades apply; the laser lens locks to one variant with three max levels; launchers get only a scope with three levels.
- Projectile paths: bullets fly over rock/crate/tree/bush but stop at wall/barricade/building/holo barrier; grenades fly over rock/crate but not wall/barricade; rockets fly over rock but not wall/barricade.
- Holo barrier: a 20-tag craftable player-only deployable with art and recipe; placing it on an empty hex blocks paths; NPC munitions never choose or resolve it.
- Plates: torso armor encodes plate material/zone and sums bonuses per zone; upgrading a vest through the API applies to effective armor and feeds battle participants plus radiation/poison defense.

Fixtures: port-0 Fastify (character+inventory routes) for API parts, pure engine for paths, :memory: DB, fs-loaded data/i18n.
