# item-stats.js

Shared item stat formatting for inventory, shop and the character doll. Armor is four hit-zone values (head/torso/arms/legs) while the character has five clothing slots — labels must never collapse zones into one string.

Exports (pure unless noted):
- `ARMOR_ZONES`, `requiredLevel(item)` (character gate from `requirements.level`, NOT the 1–8 shop tier — see `item.level` gotcha in AGENTS), `isOverLevel(item, characterLevel)`.
- `armorCoverageText`, `armorStatsHtml`, `armorTotals(items)` — per-zone coverage text/HTML and equipped totals.
- `combatStatsText`, `backpackStatsText`, `itemStatsText(item, baseItem)` — composed stat descriptions; passing `baseItem` renders green/red deltas via `statDelta` / `damageDeltaText`.
- `statBuffed` / `statDebuffed` — upgrade comparison flags.
- `statIconUrl(key)` / `STAT_ICON_BASE` — stat icon asset URLs.

All user-facing labels go through `t()`.
