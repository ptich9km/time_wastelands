# client-v176-achievements.test.js — companion

jsdom suite pinning v1.76 the achievements screen.

- Tabs and locked/unlocked cards render; progress bars show partial progress.
- Newly-unlocked achievements are highlighted; badge art hooks (fs) are
  pinned.

Gotchas: mocked API, i18n from disk, `readdirSync` asset checks; unlocked
highlight state depends on the server's `newlyUnlocked` shape in the mock.
