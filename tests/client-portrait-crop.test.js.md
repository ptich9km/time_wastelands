# client-portrait-crop.test.js — companion

Node-only suite pinning portrait crop math (pure functions, no DOM).

- `centeredCrop` covers the square viewport without empty edges.
- A landscape image centers and its offset clamps to the viewport
  (`clampCropOffset`, `minCoverScale`, `CROP_VIEW` constants).

Gotchas: pure math — keep it free of canvas/image loading so it stays
testable in plain Node.
