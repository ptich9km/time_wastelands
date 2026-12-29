# extract-city-actions.py

Extracts city action icons and hover animation frames from two Qwen sheets in
`import/` (`city_actions_static_4x4.png`, `city_actions_hover_8x8.png`) into
96x96 RGBA sprites in `client/assets/icons/ui/city/` (16 keys: shop, bank,
workshop, missions, arena, contracts, rest, hospital, dungeon, expedition,
caravan, garrison, teleport, prosperity, patrol_crime, city_robot).

- The sheets are not a regular grid: rows/columns are detected by magenta
  background projection, not equal cells; chroma key is corner-median distance
  with a magenta mask and rim cleanup.
- Watermark handling: the static robot cell is watermarked, so `city_robot.png`
  is taken from a clean hover frame; the last hover robot frames get the
  watermark blob under the feet stripped.
- Empty cells abort with `RuntimeError`; final pass asserts every output is
  96x96 RGBA (sprite contract).
- Reads `import/` only; idempotent overwrite.
