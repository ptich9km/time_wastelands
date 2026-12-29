# gen-armor-plate-art.py

Procedurally draws the three 96x96 armor plate icons (asbestos, titanium,
lead) for the torso plate slots into `client/assets/icons/plates/`.

- Rendered at 4x scale with Pillow then LANCZOS-downsampled; shared
  shield-plate silhouette with clipped corners, per-material palette.
- Asbestos: wavy fibre bands + corner bolts. Titanium/lead: hazard stripe +
  radiation trefoil.
- Pure generation, no inputs; complements `gen-armor-plate-art` counterpart in
  the item upgrade pipeline — icons only, no `data/` changes.
- Idempotent overwrite.
