# hex.js

Client-side hex math + line of sight — a manual JS port of server `game/battle/hex.ts` and `los.ts` (framework-free client cannot import TS). `tests/client-hex-parity.test.js` pins parity: any server change here must be mirrored, and vice versa.

Exports (pure functions):
- Coordinates: `hexKey`, `hexEquals`, `hexToCube`, `cubeToHex`, `hexDistance`, `cubeRound` (rounding fractional pixels back to a hex).
- Rendering math: `hexToPixel(hex, size)`, `hexCorners(center, size)` — axial→pixel for the SVG board.
- Board helpers: `inBounds(hex, mapWidth, mapHeight)`, `hexNeighbors(hex)`.
- Facing/armor: `ARMOR_ANGLE_MULT` (front 1.0 / side 0.8 / back 0.6), `getArmorAngle({attackerHex, targetHex, targetFacing})` — hit-angle multiplier for damage display.
- Movement: `buildPath(from, to, allowedKeys)` — BFS over allowed hex keys, returns the walk route.
- LOS: `hasLineOfSight(...)` and `hasProjectilePath(...)` — supercover ray walk; blockers filtered by `obstacleBlocksProjectile(obstacle)` vs the `blocksLos` flag.

Invariants: algorithms must match the server exactly (rounding ties included), which is why this file is hand-ported instead of shared.
