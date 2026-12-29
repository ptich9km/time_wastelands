# hex.ts

Pure axial-hex math (pointy-top) shared by the battle server; `client/js/battle/hex.js`
is a manual port of this file — keep both sides in sync (pinned by
`tests/client-hex-parity.test.js`).

- `HexCoord {q, r}` — axial coordinates; the battle map is the rectangle
  `0 <= q < width, 0 <= r < height`.
- `hexToCube` / `cubeToHex` — cube-space conversion used by rounding and lerp.
- `hexDistance(a, b)` — hex distance in cells.
- `hexNeighbors(hex)` — six axial neighbors, order E, NE, NW, W, SW, SE.
- `hexEquals`, `hexAdd`, `hexKey` (`"q,r"` string used as set/map key).
- `hexToPixel` / `pixelToHex` — pointy-top pixel conversion (size = center-to-corner radius).
- `cubeRound` — standard cube rounding; fixes the axis with the largest error.
- `hexCorners(center, size)` — six `<polygon>` corner points for SVG rendering.
- `hexLerpCube(a, b, t)` — cube interpolation, consumed by LOS line drawing.

No state, no RNG; everything is a pure function.
