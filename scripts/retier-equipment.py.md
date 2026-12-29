# retier-equipment.py

v0.28: stretches armor and weapons over the 22 character levels and decouples
two meanings of `level`:
- `item.level` = TIER (1-8): shop bands, assortment, drop pools;
- `item.requirements.level` = character gate, per class ladders (armor
  3 levels per tier; weapons per-category ladders, e.g. pistols end at 6,
  rifles at 22; prehistoric weapons stay at 1).

- Imported 9-21 content is folded once into tiers 6-8 (9-12->6, 13-16->7,
  17-21->8); two imported pistols get explicit gate overrides.
- Also re-levels set/weapon recipes and carries the character gate onto
  one-use scrolls (what the drop pool sorts by).
- Outputs: `data/armor-sets.json`, `data/items.json`, `data/recipes.json`.
- Idempotent: in-range tiers 1-8 are left alone; gates recomputed from tier.
- MANDATORY follow-up after folding imported levels:
  `normalize-variant-armor.py` (variant armor must be rescaled).
- Historical: the tz_l variant sets it folded were later deleted
  (`remove-tz-content.py`).
