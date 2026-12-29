# gen-hologram-barrier-art.py

Procedurally draws (Pillow, 4x supersampled + Lanczos downscale) the
holographic barrier art and extra upgrade icons:
- 96x96 item icon `client/assets/icons/equipment/hologram_barrier.png`;
- 48x48 obstacle sprite `client/assets/obstacles/holo_barrier.png`
  (wider wall scale);
- 12 upgrade icons `client/assets/icons/upgrades/{battery,lens,accelerator,accumulator}_{1,2,3}.png`
  (quality I-III variants).

- Deterministic placeholder art: no source atlas needed, safe to re-run
  (idempotent overwrite).
- Icons only; no `data/` changes. The barrier item/obstacle data lives in the
  normal content files.
