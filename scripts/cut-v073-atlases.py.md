# cut-v073-atlases.py

Cuts the v0.73 art atlases (art_extraction docs 46-54) from `import/` into
`client/assets/`: combat VFX frames, stat/buff icons (32x32), food dish
animations (96x96, 4 frames per dish), map markers (32x32) and marker
animations (48x48). The doc 52 decals atlas is not shipped yet and is skipped.

- Uses `sprite_tools.py cut-grid` with `--despill-fringe`; supports optional
  `--feet-y`.
- `drop_detached_above(path)` post-pass: flood-finds connected components and
  erases stray ones floating above the figure's top (cell bleed).
- Watermark: the dish sheet's last panel is replaced with a copy of its first
  frame (`root_flatbread_3` <- `root_flatbread_0`).
- Idempotent: every run re-cuts all listed atlases from `import/`.
- Missing sources make `sprite_tools` fail the run (`check=True`).
