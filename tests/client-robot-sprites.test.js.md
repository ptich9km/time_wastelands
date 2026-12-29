# client-robot-sprites.test.js — companion

jsdom suite pinning v0.8 the first animated robot race (Integral, Arduino).

- Asset contract: 15 runtime frames per robot under `client/assets/mobs/`;
  the static icon remains the fallback (fs check).
- Rendering: clips resolve by priority and the idle frame renders on the map.

Gotchas: fs-loaded frames plus `hexRender` SVG assertions; robots are the
template for adding new animated races.
