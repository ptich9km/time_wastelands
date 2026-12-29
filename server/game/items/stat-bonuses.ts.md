# stat-bonuses.ts

Flat stat bonuses from equipped gear (v0.8), kept separate from armor-set bonuses because both can contribute.

## Exports
- `STAT_BONUS_KEYS` (str/agi/int/end/per/intel), `StatBonusTotals`, `StatBreakdownEntry`/`StatBreakdown` (base/equipment/armorSet/food/profession/total).
- `emptyStatBonuses`, `addStatBonuses`, `statBonusesOf(item)`, `equippedStatBonuses(rows, items)`.
- `computeEffectiveStatTotals(character, gear, setStats?, foodStats?)` — the single source for effective stats: requirement checks, shop catalog, perks, capacity and battle participants all read these totals.

## Gotchas
- The `profession` slot in the breakdown is always 0 here — profession effects are multipliers/flats elsewhere, not stats.
