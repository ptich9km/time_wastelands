# client-tooltip.test.js — companion

jsdom suite pinning themed tooltips.

- A native `title` attribute is replaced by the dark game tooltip and restored
  afterwards.

Gotchas: `document.body.replaceChildren()` per test; single-test file — the
contract is minimal by design (hide/restore cycle).
