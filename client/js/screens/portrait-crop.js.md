# portrait-crop.js

Square crop dialog for a player-supplied portrait. The browser does the cropping and emits a 128×128 PNG data URL; the server validates the PNG.

- `CROP_VIEW = 320` (canvas side), `CROP_OUTPUT = 128`.
- `minCoverScale(w, h, view?)` — smallest scale that covers the viewport.
- `clampCropOffset(x, y, scale, w, h, view?)` — keeps the drawn image inside the viewport (offsets are ≤ 0).
- `centeredCrop(w, h, view?)` — initial `{ scale, x, y }`, cover + centered.
- `openPortraitCrop(file)` → `Promise<string | null>` — modal over the current page; resolves a PNG data URL on Apply, `null` on cancel/backdrop click; rejects with `image_load_failed` if the file is not an image.

Interaction: pointer-drag pans (with pointer capture), wheel zooms around the cursor (scale clamped to `[minScale, minScale * 4]`, anchor preserved in image space). Apply redraws the viewport region at `CROP_OUTPUT/CROP_VIEW` ratio onto a 128² canvas and calls `toDataURL('image/png')`.

Gotchas:
- The exported math helpers are pure so tests can pin clamping behavior without a DOM.
- Object URL is revoked on every close path; wheel listener must stay non-passive (`preventDefault`).
- Output is a data URL, not an upload — the caller sends it with the character payload.
