# gen-melee-upgrade-art.py

Draws the three temporary 96x96 melee damage-upgrade icons (quality I-III) into
`client/assets/icons/upgrades/melee_{1,2,3}.png` with Pillow (4x supersampled,
LANCZOS downsample).

- Design: a sharpened reinforced blade — I is a clean whetted edge, II adds a
  notched spine + steel reinforcement, III adds trauma spikes and a brass
  guard.
- Explicitly marked as a placeholder: replace with the generated atlas when
  available.
- Icons only, no `data/` changes; deterministic and idempotent.
