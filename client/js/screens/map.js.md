# map.js

World map: open world rendering (every visible location drawn, travel still follows the road graph), place list with search/filter, BFS route preview, auto-walk that stops on battles/ambushes, zoom/pan, blockades and live markers.

Exports:
- `TYPE_ICONS`, `TRAVEL_TIME_MS` ({ road: 900, plain: 1500 — matches the server }), `FACTION_COLORS`, `MAP_FACTION_IDS`, `mapBaseSize(viewportHeight)` (field 980–2000 px, always larger than the viewport).
- `travelWithProgress(progressEl, toId, name, baseTimeMs)` — animates the travel bar (forced reflow before the width transition), runs `travel()` and the delay concurrently, then on a battle result flashes a classified notice (blockade → ambush → golden → elite → generic) for 800 ms.
- `renderMap(root, options)` — options: `onCharacter`, `onLocation` (required), `onQuests`, `onQuestsChanged`, `onTraveled(travelResult)`, `focusLocationId`, `initialState { filter, search, selectedId, scrollLeft, scrollTop }`, `onStateChange`. v1.96: the selected destination and viewport scroll persist through `onStateChange`, so a full re-render (interlude close, language switch) restores them instead of snapping back to the current location; only a fresh map centers on the current spot.

Rendering: terrain from `map-biomes`/`map-art` (deterministic decor), faction territory wash, illustrated art markers with faction flags, animated 4-frame pulse markers (160 ms per frame) for active services, plus static markers (battle/caravan/boss/teleport/event/quest). Zoom 1–16× multiplies the base size, keeping the world point under the cursor fixed; mouse drag pans and must not select. Sidebar: search + type/danger filter (persisted), detail panel, place list (type · levelRange · BFS distance or `no_route`), collapsible legend + always-visible legend bar.

Travel: single step via context menu / panel button (`travelStep`, adjacency enforced client-side with `not_adjacent`); `startAutoRoute` walks the BFS path step by step, calling `onTraveled` and stopping when the server returns a battle/npcEncounter/ambush or the destination is reached. Right-click opens a context menu (travel / auto-route / close), clamped to the viewport.

Gotchas:
- `travelStep` errors: `active_dungeon_run` reuses the dungeon error key; others map to `ui.map.error.<code>`.
- `traveling`/`autoRunning` flags gate all travel UI; markers re-render on every zoom/pan (HTML markers, not canvas).
- `data.current` is updated from the travel reply (`toLocationId`), never assumed.

v1.96.1: route planning includes the paid teleport network. `/api/world` now
returns `teleports` (id/from/to/fee) and `characterLevel`; `bfsPath` treats
teleport routes as edges, so a faction outpost reachable only by teleport gets
a short route instead of an 18-step overland path through endgame content.
Teleport steps render with a teal fee badge (`map-route-teleport`) and steps
whose `levelRange` starts above `characterLevel` with a red skull
(`map-route-danger`); dots repeat the classes on the map line. `startAutoRoute`
pays a hop via the `teleport` API instead of `travel` when the step is a
teleport edge.

v1.99: the ground is baked. Static layers (radial wash, dirt/biome tiles,
blurred biome blobs, soft-light relief) come from
`client/assets/textures/map/ground_baked.png` (scripts/bake-map-ground.py,
see its .md); the SVG patterns, biome masks/layers and the relief image are
gone, and so are the CSS drop-shadows on terrain stamps and markers (shadows
baked into the PNGs via sprite_tools bake-shadow). The faction territory wash
is dynamic, so it is rasterized once per refresh into an offscreen canvas
(12x12 controller grid + one blur pass) and drawn as a single SVG image
(`.map-territory-image`); in jsdom (no canvas) the wash is skipped. Marker
badges: siege and a blockade with status 'mobs' animate battle_pulse, a live
mine boss animates boss_aura (`bossHere`), an active caravan animates
caravan_move (`caravanHere`) — both flags come from /api/world; faction flags
and teleports stay dynamic DOM/CSS.
