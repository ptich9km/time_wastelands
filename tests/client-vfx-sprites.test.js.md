# client-vfx-sprites.test.js — companion

Node-only suite pinning v0.37 the painted projectile atlas: four 192x96
frames per family, runtime files and renderer mapping kept in sync.

- Rocket, laser, plasma and Gauss each ship four frames.
- Frame selection by flight progress, clamped at both ends.

Gotchas: fs checks plus the `VFX_SPRITES` mapping; keep the cut script output
names and the mapping aligned.
