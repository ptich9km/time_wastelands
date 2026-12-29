# client-gear-icons.test.js — companion

Node-only client suite pinning v0.39 bigger equipment icons (96x96 canvas cut
by `scripts/recut-item-icons.py`).

- Every equipment sprite is cut at the 96x96 gear canvas.
- Layout contract: the 88 px doll slot art and the 68 px inventory icon must
  stay under the canvas and inside their cells, or the browser upscales.
- Rendering contract: the palette is painted art, so `image-rendering: auto`
  is required — never pixelated.

Gotchas: `fs`-loaded PNG checks plus CSS parsing; changing the cut script's
canvas size or adding `image-rendering: pixelated` gear rules breaks the
suite.
