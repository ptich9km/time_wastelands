# style.css

Main application stylesheet for all non-battle screens and shared chrome
(`client/index.html` loads it before `battle.css` and `ui-textures.css`).

## Major areas
- Theme variables and global reset (`:root`, scrollbars, body, screen/panel).
- Topbar, language switch and game-nav with its icon buttons and action slots.
- Right rail (`right: fixed 300px`): nearby panel/chat, world panel, city card
  and quest tracker. Rail offsets and panel side padding are 8px (2 mm).
- Location screen, instances, shops, craft, character sheet, factions, lobby,
  quests/contracts, map and modal overlays.
- Docked nearby chat: compact 11px typography and the flat inline SVG send
  button (`.chat-send`, no `.btn` frame).
- Outlaw rows (`.actor-outlaw`, `@keyframes outlawFlash`) flash dark; the
  standalone `.actor-outlaw-label` rule is gone.

## Gotchas
- Late sections override earlier compact blocks by cascade order; search all
  matches before changing a component (e.g. `.nearby-panel` appears near the
  rail base and in the v0.95 block).
- CSS pins in `tests/client-*.test.js` match exact declarations; update them
  alongside spacing/typography changes.

v1.96: removed `.battle-abandon-btn` and `.battle-modal*` rules (the battle
abandon button and its confirm modal were dropped).

v1.96.1: `.scene-teleport-pad`/`.scene-teleport-img` (clickable pad prop) and
map route marker classes `map-route-dot-teleport`, `map-route-dot-danger`,
`map-route-teleport`, `map-route-danger`.

v1.96.1 (Institute re-theme): `.teleport-dialog` compact panel (max 380px),
`.teleport-route`/`.teleport-route-name`/`.teleport-route-sub` flat rows with
gold hover; `.scene-teleport-pad` centered (left 50%, top 55%).

v1.97: `.battle-quick-slot` metrics shrank to a 49 px cube (13 mm) with a
24 px icon and 8-9 px caption/key text — shared by the battle dock overlay.

v1.99: map ground is baked — `.map-territory` blur(9px), the relief
mix-blend-mode and the per-stamp/per-marker drop-shadows are gone; shadows
live in the PNGs, the wash is a canvas-rasterized image. New badge positions:
map-marker-siege/boss/caravan.

v1.99 (battle): the base `.hex` stroke is removed (borders gone; selection
and hover set their own). New `.hex.dim` paints unreachable hexes near-black
in the player's turn; it also carries a `.battle-map-svg.has-bg .hex.dim`
variant to beat the backdrop rule's specificity.
