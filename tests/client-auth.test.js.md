# client-auth.test.js — companion

jsdom suite pinning v0.4 auth, character-select and character-creation
screens; the API layer is fully mocked with `vi.fn()` stubs.

- Login form submits and reports the account; registration switch renders
  server errors.
- Character select lists every character with level/HP/money, selects into
  the game, confirms before deleting, and hides creation at the six-character
  cap.
- Creation starts from the reference build, moves points between stats with a
  live preview, filters portraits by gender, submits name/gender/stats/
  portrait, surfaces server errors for invalid allocation, and resets to the
  reference build.

Gotchas: jsdom environment, DOM-only assertions against rendered state, no
server; the mock module shape must track `client/js/api.js` exports.
