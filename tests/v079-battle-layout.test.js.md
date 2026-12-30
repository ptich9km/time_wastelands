Client-side (fs/source-text) suite pinning battle viewport layout and hover stability.

- The board fills the viewport and scales by height relative to the 8-row Arena; the four command groups stay in one row on short/wide screens.
- Hover stability (v0.80): leaving a hex must not trigger a full board redraw; a fixed hint line is reserved so hints cannot resize the board; the mouseout fired while moving between hexes is ignored; errors render as overlays so rejected clicks cannot rescale; animated monsters tween along a fresh route.
- v0.85: the impact flash stays but the map never translates; battle banner and tactical plan are absolute overlays; button widths stay stable.

Gotcha: pure source/fs assertions on `client/` files - no DOM run.

v1.97: the map-height expectation pins the fixed 940 px reference (hex scale
frozen, no viewport growth); the tactical label assertion follows the dock
slot markup (`battle-btn-label` on the caption span).
