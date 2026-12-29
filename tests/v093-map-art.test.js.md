Client-side (fs-based) suite pinning world map art atlases.

- 32 transparent runtime sprites at 192x192 and the seamless 512x512 relief overlay exist.
- Every real location maps to an existing location icon; biome blobs are painted organically and map points resolve into them; terrain groups into dense forests, mountain ranges and groves; terrain scatters deterministically away from locations and roads.

Gotcha: pure fs/PNG checks on `client/assets/` plus client mapping code; no DB or server.
