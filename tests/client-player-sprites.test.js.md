# client-player-sprites.test.js — companion

jsdom suite pinning the v0.5 player animation atlases (cut from
`import/animation_atlas_v0.3.0.png`) plus v0.6 armor tiers, v1.04 faction
skins and movement.

- Atlases: six 128x128 frames per clip in both gender atlases; clip indices,
  gender and stance map to frames; the idle frame replaces the old `@` token;
  one-shot action clips play and west-facing frames mirror.
- Armor tiers: six tier atlases with 36 128x128 frames each.
- Faction skins (v1.04): a player keeps the normal gender/class sheet even
  with a factionId — faction bundles are for human patrol NPCs only.
- Movement: the token starts at the old hex instead of snapping to the new
  one.

Gotchas: fs-loaded atlases, `hexRender` SVG assertions; the
player-vs-patrol branch in sprite resolution is a deliberate standing rule.

v1.99.7: a player participant with a fresh moveSeq/movePath replays the route
(token at the route start, walk clip armed) instead of snapping.
