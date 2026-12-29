# location-hotspots.js

Clickable zones overlaid on generated city views. Coordinates are fractions of the 2048x816 frame; only landmarks explicitly reserved in the art generation prompts are listed — all other services stay in the action panel.

Exports:
- `LOCATION_HOTSPOTS` — per-city arrays (`zarya`, `pepel`, `rusty_key`, `caravan_stop`): NPC clicks, shops, craft and rest zones.
- `NON_CITY_HOTSPOTS` — v1.07 dungeon portals in wilderness locations (mine entrance, rotten hollow, quiet domes, pine forest, institute 9); each opens the dungeon living there.

Entry shape: `{ kind, target, x, y, w, h, labelKey }` (`target: null` for generic actions). Pure data — hit-testing and rendering live in the location screen. Coordinates must match the background prompts in `art_extraction/`; moving art means updating these numbers.

v1.96.1: `caravan_stop` (Dragon Port) hotspots repositioned for the new
techno-city backdrop — trade awnings left-of-center (shop), glowing doorway on
the right wall (rest).
