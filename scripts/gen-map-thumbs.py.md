# gen-map-thumbs.py

Builds 160x90 JPEG thumbnails of every battle background in
`client/assets/battle-bg/` into `client/assets/map-thumbs/<backdrop>.jpg`
(quality 82, ~170 KB total), so the world map can draw all POI tiles cheaply.

- Thumbnails are named after the backdrop file; shared mine-family backdrops
  produce one thumbnail reused by all mines of that family.
- Fill-then-centre-crop framing, matching the retired ffmpeg pass; replaces
  `gen-map-thumbs.sh` (Pillow instead of ffmpeg).
- `--check`: reports stale/missing thumbnails by mtime, exit code 1 if any.
- Idempotent: rebuilds everything on a normal run; run after
  `cut-location-backdrops.py` when backdrops change.
