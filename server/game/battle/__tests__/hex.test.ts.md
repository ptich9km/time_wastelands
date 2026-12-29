# hex.test.ts

Vitest suite for `hex.ts` math — the smallest and cheapest suite; pins the
server-side hex semantics that `client/js/battle/hex.js` must mirror
(`tests/client-hex-parity.test.js` cross-checks the port).

Covers: `hexDistance` (identity, adjacency, longer paths), `hexNeighbors`
(order E, NE, NW, W, SW, SE), cube conversion (`hexToCube`/`cubeToHex`, x+y+z=0),
helpers (`hexKey`, `hexEquals`, `hexAdd`), and `hexToPixel`/`pixelToHex`
round-trips for the pointy-top layout.
