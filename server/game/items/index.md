# server/game/items — companion docs

- ammo.ts.md — pack/round inventory representation and caliber bonus selection.
- armor-plates.ts.md — torso plate slots encoded in legacy upgrade columns.
- bound.ts.md — soulbound detection: bound_to owner or bound tag.
- capacity.ts.md — inventory cells, pockets vs backpack, fit gates before any grant.
- condition.ts.md — per-instance durability, permanent repair degradation, cost math.
- dismantle.ts.md — salvage to materials at 50% of vendor value; dismantle gates.
- display.ts.md — effective item view for the UI (condition + upgrades + plates + quality).
- load-status.ts.md — shared carry-load and overweight AP penalty calculation.
- migrate-stacks.ts.md — boot migration: merge duplicate stacks, split unique stacks.
- migrate-upgrades.ts.md — boot migration: melee accuracy upgrades move to damage.
- quality.ts.md — instance quality tiers, armor multipliers, drop rolls.
- stat-bonuses.ts.md — effective stat totals from gear/sets/food; single source.
- unique.ts.md — which item types are per-instance (never stack).
- upgrades.ts.md — per-family upgrade slots and the energy choice-slot encoding.
- weight.ts.md — carry capacity, inventory weight, load AP penalty.
