# client-v187-repair-material-icons.test.js — companion

jsdom suite pinning v1.87 repair card material chips.

- Each repair requirement renders as an icon chip with have/need counts
  instead of wrapped material names (a 280px panel made text unreadable).
- A short stack disables the repair button instead of failing on click.

Gotchas: mocked API, i18n from disk, fs icon checks; the disable-before-click
behavior is the pinned UX.
