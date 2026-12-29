# mob-sprites.js

Animated ordinary-mob atlases (v0.21). Each mob owns four clips (`idle`, `walk`, `attack`, `death`) under `client/assets/mobs/<mobId>/` plus a static `idle_1` fallback. Covers the level 1–6 roster and level 9–25 mobs; boss-tier mobs live in boss-sprites.js.

Exports:
- `MOB_CLIP_NAMES`, `MOB_IDS` — clip list and roster keys.
- `mobArt(mobId)` — per-mob clip table and scale, null when unknown.
- `mobClip(mobId, name)` — clip spec (frames/fps/loop; idle 4fps loop, walk 8fps loop, attack 12fps one-shot, death 6fps one-shot).
- `mobFrameUrl(mobId, name, index)` — frame PNG URL.
- `mobClipPriority(name)` — highest-priority clip wins when several triggers arrive in one WS update.
- `mobClipFromEntry(entry)` — resolves the clip to play from a battle-state entry.

Clip-priority ordering is the contract hex-render relies on; do not reorder.
