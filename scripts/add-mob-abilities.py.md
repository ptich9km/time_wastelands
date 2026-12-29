# add-mob-abilities.py

v1.05: assigns telegraphed abilities to every listed mob id (level >= 9 plus
the v1.03 high-level mobs). All abilities reuse existing mob-kind machines
(slam / aimed_shot / spore_cloud / heal_allies / rally_allies); pounce is a
short-radius slam, howl is rally_allies with a wolf-flavoured name.

- Outputs: `data/mobs.json` (replaces each listed mob's `abilities` array),
  `data/i18n/{ru,en}.json` (shared howl/pounce keys, always overwritten).
- Fails loudly (`SystemExit`) if any mob id in the table is missing from
  `data/mobs.json`.
- Idempotent: the ability table is authoritative, so re-runs are safe.
- All abilities carry `telegraph: true`; damage multipliers and HP thresholds
  (`belowHpPct`) follow the x2 telegraph rule from the battle config.
