# client-perks-art.test.js — companion

Node-only suite pinning v1.64 perk board art contract.

- Five branch backdrops ship at 512x768.
- Fifteen 64x64 RGBA perk icon tiles ship on disk.
- CSS wiring: pending perk icons are dimmed, taken icons colored.

Gotchas: pure fs + CSS assertions against `client/assets/`; icon count is
pinned — adding a perk requires adding a tile.
