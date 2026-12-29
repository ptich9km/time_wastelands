# gen-favicon.mjs

Generates the browser favicon set from one vector geometry (single source in
this file): radiation trefoil on a rusty gear plate in the game's dark/amber
palette.

- Outputs: `client/favicon.svg` plus rasterized `client/favicon-32.png` and
  `client/favicon-180.png`.
- No image libraries: the PNG encoder uses only Node built-ins (zlib) with 4x
  supersampling; run with `.tools/node/bin/node scripts/gen-favicon.mjs`.
- Geometry lives in module-level constants (WEDGE, RING, PLATE, GEAR); the SVG
  and the rasterizer must stay visually consistent if those change.
- The SVG carries the game title in Russian as an aria-label (user-facing
  string, allowed).
- Idempotent: overwrites the three output files.
