# robot-sprites.js

Minimal animated robot clips (v0.8): one 4x4 atlas per robot from art_extraction/22-robot-race; the static `<robot>.png` stays as fallback.

Exports:
- `ROBOT_IDS` — robot_integral, robot_arduino, robot_stm32, robot_orange_pi, robot_raspberry_pi, ...
- `robotArt(id)` — clip table or null for unknown ids (fallback to static art).
- `robotClip(id, name)` — idle/walk loop, attack/death one-shot, per-robot fps.
- `robotFrameUrl(id, name, index)` — frame URL.
- `robotClipPriority(name)` — same clip-priority contract as mob/boss sprites.

Mirrors the mob-sprites.js API shape so hex-render treats all participant sprite kinds uniformly.
