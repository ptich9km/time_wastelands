# backgrounds.js

Registry of battle/location background art that actually exists in `client/assets/battle-bg/`. The list is explicit so locations without generated art get the default backdrop instead of 404 noise.

Exports:
- `BATTLE_BACKGROUNDS` — Set of location/dungeon ids with art; add a filename here when the image lands.
- `LOCATION_BACKDROP_FAMILY` — location id → art family key (locations sharing one backdrop).
- `backdropKey(locationId)` — family resolution.
- `LOCATION_BACKGROUNDS` — ids with a dedicated city/location illustration.
- `locationBackgroundUrl(locationId)`, `mapThumbUrl(locationId)` — location screen and map thumbnails.
- `battleBackgroundUrl(locationId, dungeonId)` — battle backdrop, dungeon ids take priority.

Pure data + URL helpers; no fetching or rendering.
