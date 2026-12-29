# pictures.js.md

Picture dictionary for the language mini-games ("word from picture",
"ugly word"). Every entry is simple inline line-art SVG — no raster
symbols, no emoji.

## Exports

- `PICTURES` — map of `pictureKey` → inline SVG markup. Keys mirror
  `pictureKey` values from the server word bank
  (`server/game/parental-control/words.ts`); exported so tests can
  cross-check it against the server bank.
- `pictureSvg(key)` / `pictureHtml(key)` — render a picture, falling back
  to a neutral gift-box drawing for unknown keys so the task stays
  answerable.
- `hasPaintedPicture(key)` / `paintedPictureUrl(key)` — painted atlas art
  overrides where available.
- `parentalTileUrl(name)` — parchment tile backgrounds.
- `hasDedicatedPicture(key)` — whether a dedicated (non-fallback) picture
  exists.

## Gotchas

- Adding a word on the server requires adding its key here (or accepting
  the fallback box); the tests pin the parity.
