# client-battle-attack-ux.test.js.md

jsdom/vitest suite pinning the battle screen's click and input UX
(`client/js/screens/battle-map.js` + `hex-render.js`). Loads the real
screen modules; server responses are stubbed.

## Covered behavior

- Direct click on an empty hex moves without entering move mode.
- L0 compositing layers render; biome is picked correctly.
- Closing the weapon panel or zone picker leaves shoot mode so clicks move
  again.
- Adjacent crate opens instead of moving onto its hex.
- Psi panel sends an ability action on the clicked mob; hex abilities fire
  on the second click on the same hex.
- Tactical mode queues actions and submits one batch.
- Hotkey 1 opens the weapon picker; E ends the turn (works on Russian
  layout, second press only); reloading drops the pending end-turn
  confirmation.
- Throw menu sends a throw action for the selected item.
- Equipped weapon display; flare from a direct mob click; zone picker opens
  on mob click and repeats attacks while AP remains; floating compact
  four-zone picker with body-part art.
- Magazine upgrade shown once; held-key aiming + second-click fire; melee AP
  labeled as a strike; corpses removed from the roster after the round.
- Escape zone: hint on hovering the leftmost column; glow layer rendered as
  a pulsing green overlay.

## Gotchas

- Tests read the real module sources from disk (fs) — renaming client files
  breaks imports here.
- Timers/animations use vi fake timers; async renders need the `settle`
  pattern.

v1.96: the abandon button is gone from the character card (exit runs through
the battle result overlay).

v1.97 updates: 7 dynamic + 13 static (`battle-qb-slot`) dock slots instead of
the old 3 command groups; abilities arm directly from quick slot 4 (no picker
panel); the participants panel is always visible and the log opens via
`[data-log-toggle]`; the dock replaced `.battle-actions` in `battle-main`.

v1.99.7: move clicks pin `{ type: 'movePath', path }` (single WS action per
walk), plus a multi-hex test asserting exactly one batched action.
