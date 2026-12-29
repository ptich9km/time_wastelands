# balance-sprint.py

v1.03 balance sprint, applied as a single idempotent data pass:
- Gauss rifles: undo the v0.99 x2 damage spike (uncharged shots stay 0.5x in
  the engine).
- Light pistols: raised per-shot damage to keep pace with burst firearms.
- Machine guns: per-shot damage lowered so heavy MGs stop outperforming medium
  firearms two tiers above.
- Fixes the tier 7-8 dip for medium rifles and smooths the energy line; trims
  the tier-1 starter shotgun outlier.
- World spawns: prunes any spawn row whose mob level falls outside the
  location's `levelRange`; selected locations get full replacement tables.

- Outputs: `data/items.json` (damage rows), `data/world.json` (spawn tables).
- Validates mob ids and level ranges while pruning and raises `SystemExit` on
  any inconsistency; replacement tables must satisfy the same invariant.
- Not recommended to re-run casually: it is safe (values are pinned, pruning is
  a no-op once clean) but it will silently trim future mobs spawned outside
  their level band.
