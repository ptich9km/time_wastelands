Client-side (jsdom-free, fs-based) suite pinning map biome tiles and location backdrops.

- Four biome tiles are seamless 512x512 RGB images; edge pixels stay in the same color range as interior pixels (seamlessness).
- Every backdrop family ships at the 2048x820 frame size; only real mine locations map to existing families; every mine gets a backdrop without duplicating art; backdrops and thumbnails stay in sync.

Gotcha: reads PNGs from `client/assets/` and inflates them with zlib to check pixel dimensions - missing art fails here, not in code.
