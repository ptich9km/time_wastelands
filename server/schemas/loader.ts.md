# loader.ts

Boot-time data pipeline. Reads and Zod-parses every file in
data/, generates mine dungeons, then cross-validates everything;
any parse or cross-validation error EXITS the process (invalid
data must never reach the game).

Exports:
- `GameData` — the fully typed data bundle; many fields are
  optional so partial test fixtures stay valid.
- `loadServerConfig(dataDir)` — parses data/config/server.conf
  (hand-written INI parser: `[section.sub]`, `key = value`,
  `#` comments, multi-line JSON arrays; `readJsonc` also strips
  JSONC comments) with the legacy server.json fallback and safe
  defaults when neither exists.
- `loadGameData(dataDir, serverConfig?)` — parse order matters:
  world/items/mobs first so reference id sets can be built, then
  reference-aware schemas (quests incl. PATROL_MOB_IDS, dungeons
  after appending `generateMineDungeons(mineCatalog)` output,
  blockades, mines, missions, recipes), then `crossValidate`.
- `crossValidate(data)` — collects errors and throws one combined
  message. Enforces the content-source invariants:
  - sectors/world layout, city levelRange [1,3], teleport rings;
  - workshop training must NOT sell gear recipes (those are
    one-use blueprints only) and must not duplicate scroll offers;
  - faction blueprints: tag/recipe/output/tier consistency and
    full coverage of faction-tagged gear;
  - lab blueprints cover all energy/gauss weapons and those stay
    out of shops and training;
  - library blueprints cover gate 1-6 non-faction non-lab gear,
    scroll ownership exclusive between the three catalogs;
  - contracts, shops (starter weapon in stock, faction weapons
    only in the owning faction's shop), NPCs (one master per
    profession, guild contacts), recipe drops pools etc.

Gotchas: `stripJsonComments` preserves string contents and
offsets; engine code must not re-read data files — use the
GameData bundle.
