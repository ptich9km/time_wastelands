# client/js/battle — index

Companion docs for this directory:

- `backgrounds.js.md` — registry of existing battle/location backdrop art, family
  resolution and URL helpers.
- `boss-sprites.js.md` — animated boss atlases: six clips per boss, clip priority,
  phase/special triggers, mirroring and golden/elite CSS variants.
- `gather-cursor.js.md` — resource-gathering cursor: pure hover-state resolver
  (far/blocked/ready), art-set mapping and CSS cursor values.
- `hex-render.js.md` — pure SVG battle-board renderer: draw order, layers,
  transient VFX, viewport-fit gotchas.
- `hex.js.md` — hex math + LOS manual port of server hex.ts/los.ts; parity is
  pinned by tests and both sides must stay in sync.
- `mob-sprites.js.md` — ordinary-mob animation atlases: four clips per mob,
  clip specs, priorities and battle-entry clip resolution.
- `player-sprites.js.md` — player battle sprites: legacy 6-frame gender clips and
  compact faction bundles, sprite directory resolution, move tween, mirroring.
- `robot-sprites.js.md` — robot animation clips (4x4 atlases) with the same
  clip/priority API shape as mob and boss sprites.
- `terrain.js.md` — deterministic procedural battlefield terrain: palettes per
  location type, seeded hex colors, ground pattern marks.
- `vfx-sprites.js.md` — painted projectile frame rows (rocket/laser/plasma/gauss)
  and progress-based frame picking; procedural kinds stay null.
- `weapon-effects.js.md` — single weapon-to-projectile-profile mapping shared by
  the renderer and the audio layer; impact decals.
