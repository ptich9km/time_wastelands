# gen_forage_wood.py

Procedurally draws one 64x64 battlefield forage prop — a rope-bound wood
bundle (three logs, cut end rings, twigs) in the art-doc-48 chunky style —
into `client/assets/forage/wood.png`.

- Pillow only, drawn at 4x and Lanczos-downsampled.
- No inputs, no `data/` changes; deterministic and idempotent overwrite.
- Runs standalone; the forage mechanic references the fixed output path.
