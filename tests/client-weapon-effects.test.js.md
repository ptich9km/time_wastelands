# client-weapon-effects.test.js — companion

Node-only suite pinning v0.37 weapon-family effect profiles (pure mapping).

- Launchers, Gauss, energy, plasma and flare families get distinct
  projectile/tracer profiles.
- Explosive profiles carry a flight time and a blast flag.

Gotchas: pure mapping test — the SVG layer itself is covered by
client-battle-effects; adding a weapon family must extend
`weapon-effects.js` mappings here.
