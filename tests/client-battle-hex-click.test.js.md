# client-battle-hex-click.test.js — companion

jsdom suite pinning v1.47 hex click resolution in the battle map renderer.

- Clicks on token child elements (shadow, HP bar, glow) resolve to the
  parent's data-hex, not only the exposed map polygon; crate and forage glow
  children resolve to their hex the same way.

Gotchas: builds real SVG via `hexRender` and dispatches DOM click events;
afterEach resets globals. The contract is "any descendant resolves upward" —
adding a new overlay layer must keep clicks resolvable.
