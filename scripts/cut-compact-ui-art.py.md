# cut-compact-ui-art.py

Cuts the Qwen compact-UI icon atlas (`import/ui_compact_icons_atlas_4x4.png`,
2048x2048 magenta 4x4 sheet) into 15 runtime 32x32 RGBA icons in
`client/assets/icons/ui/compact/` via `sprite_tools.py cut-grid` with
`--despill-fringe`.

- Cell 16 is the reserved watermark slot and is not cut.
- Frames: shop_regular/shop_faction/shop_office, faction/lobby/perks headers,
  five branch icons, wallet, office store/blueprint, faction tokens.
- Wipes all old PNGs in the output directory before installing the fresh set;
  a missing cut frame aborts the run.
- Reads only from `import/` (never modifies it); deterministic, so idempotent.
