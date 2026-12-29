# client-battle-cursor.test.js — companion

Node-only client suite pinning v0.71 dynamic gathering cursor for battlefield
resources.

- Cursor state machine switches between far, blocked and animated ready
  states; item-specific art is picked and the four ready frames cycle.
- Asset contract: every runtime cursor frame ships as a 32x32 PNG on disk.
- Integration: the dynamic cursor rules are wired into the battle stylesheet.

Fixtures/gotchas: `fs`-loaded sources (frames + CSS); renaming cursor assets
or the `battle.css` hook breaks the suite.
