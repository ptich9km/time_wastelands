# helper.js

City helper robot guide — the in-world reference for game mechanics and hotkeys. The same panel opens from the robot NPC dialog and from the compact helper button in the city rail card. Pure static content, no API.

- `HELPER_ART`, `HELPER_MECHANICS` (8 sections, each `titleKey`/`descKey`/5 `pointKeys`), `HELPER_HOTKEY_GROUPS` (global/battle/tactical) — the content data itself.
- `helperKeyLabel(token)` — tokens starting with `@` are i18n keys, others render literally.
- `buildHelperPanel(options)` — two-tab panel (mechanics grid / hotkey groups with `kbd` chips, `+`/`…` tokens join instead of becoming keys); `activeTab` and `onTabChange` let a host persist the tab.
- `openHelperModal(options)` → returns the close function; modal reuses `.npc-dialog-overlay` styling, Escape/backdrop/button close.

Gotchas:
- All content keys (`ui.helper.*`, `npc.robot_helper.name`) must exist in both i18n files — this file is essentially an inventory of static keys; adding a mechanic or hotkey means adding ~7 keys × 2 languages.
- Hotkey rows with the same key twice (`['E','E']`) render as `E / E` — the separator logic inserts `/` only between non-joiner tokens.
- `openHelperModal` returns its remover so callers (e.g. NPC dialog flow) can close it programmatically.
