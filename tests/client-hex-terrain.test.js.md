# client-hex-terrain.test.js — companion

jsdom suite pinning v0.5 hex terrain layer rendering and background selection.

- Board: background, grain pattern and per-hex terrain colors render; the
  palette changes when the battle location changes.
- Backgrounds: a location background image is added when a URL is supplied;
  dungeon ids are used as-is without a second `dungeon_` prefix; city scenes
  use dedicated interactive views.
- Special scenes: the caravan truck is drawn on an interception battlefield.

Gotchas: exercises `hexRender` on real SVG plus the `backgrounds.js` URL
mappers; the no-double-prefix rule for dungeon ids is a live regression guard.
