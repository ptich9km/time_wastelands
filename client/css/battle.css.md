# battle.css.md

All battle-screen styling: board layers, animations, token overlays,
participant panels, log and the full result overlay. Loaded by
`index.html` before `ui-textures.css` (which deliberately overrides the
panel frame afterwards).

## Sections (in file order)

- Board sizing — battle is the one screen using full desktop width;
  full-bleed board cancels the shared `.panel` margins.
- SVG layers — animation classes added by `hex-render.js` on WS updates:
  smoke/fire as hex areas, throw preview blast radius, yellow explosive
  telegraphs (NPC grenades/rockets), robot laser telegraph line, telegraphed
  enemy actions marking the hexes they will hit next turn.
- Escape zone (v1.89) — leftmost column, soft pulsing green glow; standing
  there two round-end turns completes the retreat.
- Procedural status effects, projectiles/tracers/blasts/scorch layer (above
  tokens), persistent ground decals (rebuilt every redraw — clicks still
  reach hexes).
- Participants, turn indicator, log colors, full result overlay.
- Sprite overlays: pointer-events disabled so hover/click reach hexes;
  animated mobs (static idle fallback), boss golden/elite frames,
  crate pickup, golden mob glow ring, four limb HP bars, debuff badges,
  stealth aggro ring, enemy-turn walk trail, caravan truck.
- Responsive rules for laptops/125% zoom and narrow single-column battles.

## Gotchas

- Status lines and banners must not change in-flow height — that rescales
  the viewport-fitted board (see `battle-map.js.md`).
- Layer order matters: transient VFX sit above tokens, decals below;
  changing `z-index` breaks click routing.

v1.97 full-bleed battlefield: `.battle-dock` overlay (z-index 25, bottom
center, pointer-events managed on children), 49 px slot cubes (13 mm),
`.battle-qb-group` trays with 8 px gaps, items/error/plan popups float above
the dock. `.battle-side` is absolute top-right (300 px, translucent panels,
pointer-events none on the column / auto on panels). `.battle-map-view` height
froze at `calc(940px * var(--map-height-ratio))` — a fixed reference instead
of the viewport, so hexes stopped growing with the window (the dock overlay
had freed the full screen height and the old `100% * ratio` scaled the board
up). The max-height:760px media no longer hides the quickbar.

v1.97.2: the missed point 3 fix — `.battle-layout` was still a
`1fr 320px` grid, so the absolute side overlays floated over a reserved
(right, empty) column and the field did not span the screen. Now
`grid-template-columns: minmax(0, 1fr); gap: 0` (specificity beats the later
plain-class rules), the side cards hang over the field and the battlefield
is truly full-screen.

v1.97.2: right side has NO panels at all (TZ style) — lists sit directly on
the field, rows flush (margin 0, gap 0), character card transparent with only
vitals + buttons.

v1.97.3: participant rows pin `flex: 0 0 auto`, no border/background (the old
`flex: 1 1 220px` from style.css stretched one row into a giant empty frame).
Board height `max(100%, min(100%,940px)*ratio)` — short maps fill the screen.
Sprites pixelated.

v1.97.5: board height = calc(100% * --map-height-ratio); the 940px baseline
and max() trick are gone (ratio carries the real pixel height from hex-render).
