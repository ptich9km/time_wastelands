Pins armor skill scaling and the tier-vs-gate fix.

- The flat armor skill bonus scales with character level, not raw skill points; a level-1 weapon stays useful against a full level-1 heavy set.
- Armor absorption uses the character gate, not the item tier: high-tier armor worn at its gate is not capped at the 65% diminishing value.

Fixtures: pure formula suite (armorAbsorb + skillArmorBonus) with fs-loaded config; no DB or server.
