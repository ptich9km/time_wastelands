# city-icons.js

City action icons and hover animation cut from the Qwen atlases (static 4x4, hover 8x8). Legacy 32px atlas names are mapped through `CITY_ICON_ALIASES` so the location action builder keeps its old keys.

Exports:
- `CITY_ICON_KEYS` / `CITY_ICON_ALIASES`, `resolveCityIconKey(name)` — alias-aware validation, null for unknown names.
- `cityIconUrl(key)` / `cityIconFrameUrl(key, frame)` — static and hover-frame URLs.
- `preloadCityIconFrames(key)` — preloads the 4 hover frames once per key.
- `bindCityIconHover(button, key)` — starts a 110 ms frame-cycling hover animation; timer tracked in a WeakMap so rebinding never leaks or double-animates.

Gotcha: only keys in `CITY_ICON_KEYS` resolve; adding a city action requires adding its key here plus the atlas frames.
