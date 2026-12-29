# client-battle-grade.test.js — companion

jsdom suite pinning v0.56 L0 battlefield atmosphere presets: `atmosphereFor`
is a pure mapping from location to visual preset.

- Explicit art weather on a location wins over the terrain kind (a foggy ruin
  stays foggy).
- Terrain kind is the fallback; a missing location still yields a preset.

Gotchas: no fixtures beyond importing `battle-map.js`; keep the function pure
— pulling DOM or API calls into it breaks this suite's premise.
