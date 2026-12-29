Pins the v1.49 progression audit across the whole game.

- Reachability: zero unreachable items and zero empty non-city spawn tables; resources serve through the real shop API with gear sold only as lots.
- Curve: 19-21 XP smoothing, mission rewards scale for overleveled repeats, mission battle XP penalizes when overleveled, cap XP converts to money.
- Stats: six points per level (138 total at level 22); paid respec refunds stats and manual perks but keeps auto rank perks.
- Skills: weapon training curve reasonable, cooking ranks reachable, weapon/armor/medicine train inside missions at half speed; profession blueprints filter to the matching profession on loot rolls.
- Safety/world: unequipped bound junk can be retired without refund, equipped cannot; the Europe teleport sits next to old_hospital with key resources stocked; hostile capital guards scale to the intruder's level.
- Combat: high-level mob HP/damage compressed with armor on every mob; tier-8 armor at gate 22 absorbs more than tier-4 did at gate 10; out-of-battle medkit healing scales with level.
- Choices/psi: weapon choice stays out of training, level-1 armor sets have a source, profession missions gate; psi requires awakening and psi damage scales with level/intellect.

Fixtures: port-0 Fastify, :memory: DB, audit helpers (auditItemReachability/auditWorldContent), fs-loaded data/i18n. Broad regression net.
