# client-workshop-art.test.js — companion

Node-only suite pinning Art 31: workshop background and tab icons.

- Three tab icons ship as 32x32 RGBA sprites.
- The workshop background ships as a 1920x1080 opaque PNG.
- The background is wired through the craft screen layer (CSS hook).

Gotchas: fs checks plus CSS hook assertions; the sprite contract is what the
CSS layer and `craft.js` rely on.
