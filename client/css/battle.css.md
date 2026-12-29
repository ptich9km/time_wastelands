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
