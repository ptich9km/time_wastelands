# VFX projectile atlas (v0.37)

`import/VFX-atlas.png` is the painted projectile sheet generated from the prompt
in the conversation. It is 2048×2048, 4×4, rgba, flat magenta `#FF00FF`.

| Row | Family | Runtime kind | Files |
| --- | --- | --- | --- |
| 1 | RPG / grenade-launcher rocket | `rocket` | `rocket_1..4.png` |
| 2 | laser bolt | `laser` | `laser_1..4.png` |
| 3 | plasma orb | `plasma` | `plasma_1..4.png` |
| 4 | railgun slug | `gauss` | `railgun_1..4.png` |

The sheet's last frame has the Qwen watermark below the railgun slug. A luma
mask is wrong here: it also removes the bright steel body and paints a magenta
hole in the slug. `scripts/cut-vfx-atlas.py` fills only the bottom strip
(`1540,1860 → 2048,2048`) with magenta, then cuts the 16 cells.

## Cut

```bash
PYTHONPATH=/tmp/opencode/pylibs python3 scripts/cut-vfx-atlas.py
```

The script writes `client/assets/fx/projectiles/*.png` (192×96, transparent,
premultiplied resize, 1 px despill). It uses `sprite_tools.py cut-grid` with
`--canvas-w 192 --canvas-h 96 --figure-h 84 --align center --despill`.

Do not `cut-rows` this sheet: the cells are aligned to the nominal 512 px grid.
Do not ship the `_report.json`/`_contact.png` that the cutter optionally writes;
the runtime only needs the 16 PNGs.

## Runtime

- `client/js/battle/vfx-sprites.js` owns the frame lists and preloads them.
- `hex-render.tracer()` still owns the flight path, arc, mirroring, muzzle flash
  and landing time. When a painted frame list exists it uses `<image>` instead of
  the procedural projectile shape; bullets, thrown grenades, flares and melee
  stay procedural.
- Impact marks, one-hex blasts and scorch are still procedural: the atlas only
  supplies the projectile body. This keeps ground decals aligned to `hexSize`.
- `gauss` is the existing weapon profile name; the railgun row is mapped to it.
- The frame is chosen by flight progress (`vfxFrameAt`), so the exhaust/trail
  grows over the 430–540 ms flight.

## Re-cut checklist

1. Keep the original in `import/` only.
2. Check the Qwen mark at the bottom-right; adjust the strip in the script if a
   future generation moves it.
3. Run the script.
4. Inspect `rocket_1`, `laser_1`, `plasma_1`, `railgun_4` for transparent edges
   and no logo fragments.
5. Run `tests/client-vfx-sprites.test.js` and the battle effect tests.

## Optional prompt (for another generation)

```text
Create a game VFX projectile sprite atlas, not an illustration or poster.
2048x2048 PNG, fixed 4x4 grid of 16 equal 512x512 cells, flat solid magenta
#FF00FF background, no alpha, no text, no labels, no numbers, no shadows, no
grid lines, no border, no watermark, no character, no hand, no weapon.
Four horizontal rows, four animation frames per row, left-to-right, each
projectile centered and facing right. Row 1: grenade-launcher/RPG rocket with a
stubby olive-green warhead, orange exhaust and short chunky smoke trail. Row 2:
crimson/amber laser bolt with a white-hot core and straight beam tail, thick
blunt edges. Row 3: turquoise plasma orb with a white core and thick blunt
electric arcs, short comet tail. Row 4: steel railgun slug with blocky fins, a
cyan halo and a straight white-blue rail trail. Chunky readable silhouettes,
readable at 32x32 and 64x64, no thin wires/needles/micro-details, uniform
magenta for chroma keying.
```
