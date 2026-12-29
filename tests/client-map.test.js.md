# client-map.test.js — companion

jsdom suite pinning v0.10 the world map: a TimeZero-style 360x360 rectangle
with markers and roads from connections — no 20x20 cell grid.

- Rendering: the TZ rectangle, roads and only visible markers draw; zoom shows
  radiation/blockade badges; teleport pads are marked; nearby mines collapse
  into a cluster that zooms on click.
- Navigation: the current location opens without a travel request; a quest
  target focuses and offers a route; places list with route previews without
  travelling; search filters places.
- Auto-travel: walks adjacent steps and calls `onTraveled` once; stops on an
  encounter instead of walking past it.
- Interaction: right-click opens a compact vertical context menu that travels
  or closes; the map filter restores from screen state.

Gotchas: heavy `vi.hoisted` API mocks, async screen boot must settle; the
"once" contract on `onTraveled` guards double-fire regressions.

v1.96: the chosen destination (`selectedId`) and viewport scroll persist in the
screen state; a re-render restores them instead of snapping back to the
current location.

v1.96.1: the route to a teleport-only outpost carries a teleport fee badge and
auto-travel walks to the pad, then pays the hop via the teleport API;
above-level steps get danger markers.
