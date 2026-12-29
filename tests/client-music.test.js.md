# client-music.test.js — companion

jsdom suite pinning v0.8 the global soundtrack: 15 committed OGG tracks,
current nine weighted 20 and original six weighted 10, with a weighted shuffle
bag that never starves legacy tracks.

- Persistence: current track, position and stable file name survive reloads.
- Assets: all fifteen OGG files exist on disk (fs check).
- Shuffle bag: weighting keeps every track reachable; runtime URLs and a
  positive crossfade are produced.
- Toggle placement: reachable on account, select and character-creation
  screens.

Gotchas: fs assertions against `client/assets/`; track weights are a pinned
balance decision.
