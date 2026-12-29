# client-ui-textures.test.js — companion

Node-only suite pinning v0.5 UI textures actually being referenced.

- Every cropped runtime texture file exists on disk.
- The stylesheet references every texture through `border-image`.
- `ui-textures.css` is loaded after the base CSS (index.html order).

Gotchas: fs + CSS parsing only; unused texture files or missing border-image
hooks both fail — the point is no orphaned assets and no unreferenced art.
