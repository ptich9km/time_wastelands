# boss-sprites.js

Animated boss atlases (v0.7) cut from the 6x6 sheets (art_extraction/19 and the boss half of 24). Six clips per boss under `client/assets/bosses/<mobId>/`. The server is unchanged: the client reads the existing `refId` / `bossPhase` / log contract from battle state.

Exports:
- `BOSS_CLIP_NAMES` — idle, walk, attack, special, phase, death.
- `BOSS_IDS`, `bossArt(mobId)`, `bossClip(mobId, clip)`, `bossFrameUrl(mobId, clip, index)`, `bossScale(mobId)` — roster and per-boss specs.
- `bossClipPriority(clip)` — phase > special > attack > walk > idle > death-first ordering; highest wins when several triggers arrive in one update.
- `bossClipFromEntry(entry)` — clip selection from battle-state entry (phase transitions trigger the `phase` clip).

Gotchas: source art faces right — west-facing tokens mirror; golden/elite variants reuse the same frames via CSS filter, no extra sheets.
