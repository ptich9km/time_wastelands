# overlay.js.md

Blocking parental-control mini-game overlay. Opened by `api.js` when the
server rejects a gated action with `403 parental_control_required`; cannot
be dismissed. A correct answer yields a single-use pass token; the original
request is retried with the `X-Parental-Pass` header, plus a reward
presentation.

## Exports

- `resolveParentalGate()` — opens or joins the gate; resolves with the pass
  token, or `null` when the setting was switched off mid-gate.
- `isParentalGateActive()` — true while the overlay is on screen.

## Mini-games (render* functions)

- `renderSnake` / `renderNumberSnake` — operation-chain click / number
  ordering drag (1–10 or 10–1).
- `renderPyramid` — rows of arithmetic examples.
- `renderHouse` — per-room comparisons via > / < buttons.
- `renderWordFromPicture` — drag the word's own letters into cells.
- `renderUglyWord` — rebuild the correct word from tiles.
- `renderConnectCorrect` — match picture cards in two columns.

## Key internals and gotchas

- `SYMBOL_COLORS` is high-contrast for parchment tiles; yellow/yellow-green
  are deliberately absent (wash out on wood). Digits/letters get a NEW
  color on every render so the child must read the glyph, not memorize
  colors.
- `injectStyles` adds styles once (`stylesInjected` flag); `rewardChip` /
  `rewardArtName` present gear/reward art after completion.
- The gate promise is single-flight (`activeGate`) — concurrent gated
  requests join the same task.
