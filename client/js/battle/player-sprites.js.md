# player-sprites.js

Player battle sprite clips cut from 6x6 animation atlases (art_extraction/06, sections 11/11C), stored in `client/assets/player/` (male) and `client/assets/player_female/` (female).

Exports:
- `PLAYER_CLIP_NAMES` / legacy clips: `idle`, `walk`, `crouch`, `shoot`, `shootCrouch`, `melee` (6 frames each); death only exists in faction bundles.
- `FACTION_CLIPS` / `FACTION_CLIP_NAMES` — v1.04 compact bundles: 5x4 atlases per faction/armor class (20 frames incl. death); row-5 `item` frame is the fixed medkit-use pose.
- `PLAYER_FACTION_IDS` — soviet, usa, europe, china.
- `playerSpriteDir(gender, armorClass, factionId)` — resolves the asset directory (faction skins vs legacy gender dirs).
- `isFactionSkinDir(dir)`, `playerFrameSpec(dir, name)`, `playerClipFor(dir, name)`, `playerHasDeath(dir)` — directory-aware clip lookup.
- `playerFrameUrl(name, index, dir)`, `basePlayerClip(position)` — URL and default stance.
- `PLAYER_MOVE_MS` (300) — walk tween duration; `mirrorsFacing(facing)` — art faces right, so west tokens mirror.
