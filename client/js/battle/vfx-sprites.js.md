# vfx-sprites.js

Painted projectile frames (v0.37) from `import/VFX-atlas.png`, cut by `scripts/cut-vfx-atlas.py` into 192x96 transparent PNGs. Four rows: rocket, laser, plasma, railgun (mapped to the `gauss` weapon profile).

Exports:
- `VFX_SPRITES` — kind → 4 frame URLs.
- `vfxFrames(kind)` — frame list or null when the kind stays procedural (bullets, grenades, flares, melee).
- `vfxFrameAt(frames, progress)` — pick a frame from 0..1 flight progress.
- `preloadVfxSprites()` — warm the images once.

Scope: this module only supplies body frames — the renderer owns the flight path, impact mark and blast (see hex-render.js / weapon-effects.js).
