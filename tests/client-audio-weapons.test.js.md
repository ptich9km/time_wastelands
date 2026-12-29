# client-audio-weapons.test.js — companion

Node-only client suite pinning v0.19 weapon sound-effect mapping (pure
functions, no `AudioContext` needed).

- Firearm categories and tags map to concrete samples; special weapons get
  their own synth profiles; reload sounds are chosen by weapon class.
- Melee impact sounds: punches for beasts and blades, axes/hammers by weapon
  tags.
- Asset contract: every runtime melee sample file must exist on disk.

Fixtures/gotchas: sources are loaded with `fs` from the client tree, and the
last test reads `client/assets/` — renaming sample files breaks the suite.
