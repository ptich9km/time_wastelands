# cut-location-backdrops.py

Crops the 13 location backdrop squares (`import/backdrop_<family>.png`,
2048x2048 with the horizon in the top band and a watermark at bottom-right)
down to the 2048x820 battle-frame contract (2.5:1). Nothing is rescaled, only
cropped from the top (`CROP_TOP = 0`), so the watermark stays outside the crop.

- Output: `client/assets/battle-bg/<family>.png` for 13 families: 9 mine
  families + dead_facility, obsidian_quarry, sunken_city, hell_gate.
- The nine mine families are shared: 33 mine locations point at them through
  `LOCATION_BACKDROP_FAMILY` in `client/js/battle/backgrounds.js`, so 13
  images carry ~33 locations.
- Missing sources are skipped with a `[skip]` note; unexpected width warns.
- `--preview <path>` writes a stacked contact sheet of the crops.
- Idempotent, deterministic overwrite.
