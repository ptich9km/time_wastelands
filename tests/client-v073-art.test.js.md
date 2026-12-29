# client-v073-art.test.js — companion

Node-only suite pinning v0.73 art atlases 46-54 cut into runtime frames and
wired into the client.

- Every runtime frame ships with the contracted canvas size.
- Every ability has an `iconImage` that exists on disk.
- The new art is wired into the client hook points, so a refactor cannot
  silently drop painted art back to procedural fallbacks.

Gotchas: fs + CSS/source-text assertions; the "wired into hooks" checks are
grep-style, so renaming the hook variables breaks them.
