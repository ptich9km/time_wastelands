# portrait-image.ts

Custom portrait validation (v0.4). Bundled portraits are 128x128 atlas PNGs; a player may replace one with a cropped photo sent as a PNG data URL — the server accepts exactly that shape and nothing else.

## Exports
- `decodePortraitDataUrl(value)` — returns decoded bytes or null. Validates: strict `data:image/png;base64,` prefix, base64 decode, size 33 B..512 KB, PNG signature, IHDR chunk at offset 12, and width/height == 128x128 read from IHDR.

## Gotchas
- No image library involved — pure byte inspection; anything else is rejected, not sanitized.
