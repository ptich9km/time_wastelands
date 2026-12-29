# client-interlude.test.js — companion

jsdom suite pinning v0.61 the interlude card view.

- Card render: illustration slot, text, one button per answer with cost hints.
- Locked answers are disabled and append the server's reason.
- Choice flow: posting the choice shows the result report; a fight answer
  opens the battle; declining closes the overlay; a failed answer keeps the
  card open.

Gotchas: mocked API module, i18n from disk (fs), async render settling before
assertions; the "stay open on failure" behavior is the deliberate UX.
