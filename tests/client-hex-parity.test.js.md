# client-hex-parity.test.js — companion

Node-only suite pinning parity between the client hex module
(`client/js/battle/hex.js`, a manual port) and the server's
`server/game/battle/hex.ts` + `los.ts`. A server change cannot silently
desync the battle map.

- Hex math: cube conversion, distance, key, equality, neighbor order, pixel
  projection and corners, cube rounding, and `inBounds` across map sizes.
- Line of sight: `hasLineOfSight` matches for every pair over several obstacle
  maps; `hasProjectilePath` (v1.70) matches over mixed cover.
- Armor angle: adjacent and distant attacks match for every facing.
- Client-only helper: movement path building within an allowed set, null when
  unreachable.

Gotchas: exhaustive pairwise sweeps over small maps; the parity contract is
why `hex.js` must never gain client-only math beyond the sanctioned path
helper.
