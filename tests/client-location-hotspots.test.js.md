# client-location-hotspots.test.js — companion

Node-only suite pinning the v0.5 city hotspot manifest and the v1.07
non-city dungeon hotspots.

- City hotspots: cover all four generated city views; every zone stays inside
  its frame and points at real i18n keys / shop ids.
- Non-city hotspots: every location owning a dungeon is covered; each hotspot
  points at the real dungeon in that location; non-dungeon scenes get no
  building hotspots.

Gotchas: pure manifest assertions (`LOCATION_HOTSPOTS`,
`NON_CITY_HOTSPOTS`, `hotspotsForLocation`) plus fs checks; coordinates are
frame-relative — regenerating city art requires re-cutting the manifest too.
