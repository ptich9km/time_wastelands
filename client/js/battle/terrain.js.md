# terrain.js

Deterministic procedural battlefield terrain, fully client-side — no server state. The battle id seeds the hex variation; the location's type and art colors choose the palette.

Exports:
- `terrainPalette(location)` — picks a `TerrainPalette` (`{kind, base, variants[], accent, dark}`) from `TYPE_PALETTES` keyed by location type (city, road, waste, ruins, camp, ...).
- `colorForHex(palette, seed, q, r)` — hash-seeded variant color per hex; same battle id always produces the same board.
- `makePatternMarks(palette, seed)` — decorative ground marks (cracks, debris) for the renderer.

Consumed by `hex-render.js` when painting hex fills. Determinism matters: never inject `Math.random()` here — tests and screenshots rely on stable boards.

v1.99: `colorForHex` no longer rolls a per-hex random tone — that made every
cell edge visible as a grid. The color now follows a low-frequency spatial
wave (two sines with a seed-derived phase), interpolated between the two
neighbouring palette tones plus a slight slope, so adjacent hexes blend into
seamless ground. Deterministic per seed, as before.
