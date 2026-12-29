# client-city-icons.test.js — companion

jsdom suite pinning v0.91 city action icons cut from the Qwen atlases, with
hover playback.

- Manifest: the 16 atlas keys resolve, including legacy service aliases.
- Hover animation: four frames play once and return to the static icon;
  leaving stops and resets the animation.
- Gating: disabled buttons and `prefers-reduced-motion` never animate.

Gotchas: `vi` timers/animation-frame control for the frame loop; icon URLs
resolve against `client/assets/` — renaming atlas frames breaks key
resolution.
