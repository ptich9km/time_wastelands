# client-terrain.test.js — companion

Node-only suite pinning v0.5 procedural battlefield terrain: deterministic and
location-aware.

- Palettes: forest locations get a green palette; mines get the darkest one.
- Determinism: the same battle seed and hex always produce the same color;
  terrain marks (`makePatternMarks`) are deterministic and non-empty.

Gotchas: pure functions from `client/js/battle/terrain.js`; any change to the
seed hashing or palette keys is a visible-in-game change caught here.
