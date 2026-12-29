# client-mob-sprites.test.js — companion

jsdom suite pinning v0.21 animated token overlay and v0.80 movement.

- Every animated mob draws exactly one sprite plus only a hidden fallback — a
  second static icon under the animation made pipe_rat/spore_youth look
  double-headed; unanimated mobs still draw the static icon.
- Movement (v0.80): an animated monster walks along a fresh route instead of
  being left on the start hex.

Gotchas: uses `MOB_IDS`/`BOSS_IDS` manifests and `hexRender` on real SVG;
relates to the `movePath`/`moveSeq` guard — consuming an old route twice
replays stale walks.
