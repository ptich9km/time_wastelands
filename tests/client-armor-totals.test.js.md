# client-armor-totals.test.js — companion

Node-only client suite pinning v0.40 paper-doll armor totals: `armorTotals`
is what the character sheet paints next to the figure.

- A coat and a vest are summed, not max-taken; a full set sums every slot.
- Non-armor items contribute nothing.

Cross-check contract: the server's `equipment.armorValue` (covered by the
v040 armor-layers suite) must produce the same numbers, so both sides are
pinned against the same game data read with `fs` from `data/`. Gotcha: the
summation rule (sum over best-piece) is the standing design decision here.
