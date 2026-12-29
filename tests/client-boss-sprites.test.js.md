# client-boss-sprites.test.js — companion

jsdom suite pinning v0.7 animated boss atlases (spec-14 + doc 24): 12
boss-tier mobs x 6 clips, manifest as single source of truth.

- Manifest: covers all boss-tier mobs (death clip is one frame short by
  design), every clip ships 192x192 frames, frame indices wrap and match
  on-disk file names; unknown mob ids resolve to null.
- Clip triggers: log entries and fresh WS state map to attack/special/phase;
  death wins over other triggers in the same update.
- Rendering: boss art is picked before the human player-sprite branch; a
  failed frame load falls back to the static mob icon; non-boss mobs keep the
  static path; golden/elite classes apply to the boss group; west-facing
  frames mirror; death plays once and holds the last frame.

Gotchas: `fs`-loaded manifest and frames; the boss-over-human branch order in
`hexRender` is load-bearing for bandit_leader.
