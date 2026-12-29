# normalize-variant-armor.py

v0.38: rescales the generated `tz_l*` armor sets (originally built on the old
9-21 curve, then folded into tiers 6-8 by `retier-equipment.py`) to the BASE
set of their current tier and weight class.

- Premium: +2% per former level step within a tier (max +8% at tier end),
  keeping the original progression order inside each tier.
- All hit zones scale by one factor (silhouette preserved); tier ids,
  requirements and set ids untouched; weapons out of scope.
- Run after `retier-equipment.py`; sets with no same-tier/class base are
  skipped with a note.
- Idempotent: a scale factor within 0.5% of 1 is skipped.
- Historical context: these tz_l sets were later removed entirely by
  `remove-tz-content.py`; kept for reference only.
