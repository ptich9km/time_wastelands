Pins sprite/icon assets on disk for the whole game (fs-based, no DB).

- Every mob has 48x48 base, golden and elite sprites; every location has a wide battle background; city views exist separately from battle terrain.
- Every item iconImage points at a real PNG named after the item; loot icons re-cut from surviving atlases; equipment icons sit on the 96x96 gear canvas; every NPC has a 128x128 portrait; crafted recipe outputs have icons.
- Scene vignettes are 512x512; POI props are 96x96.

Gotcha: pure fs checks against `client/assets/` - art gaps fail here.
