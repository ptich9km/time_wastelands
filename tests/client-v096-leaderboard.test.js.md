# client-v096-leaderboard.test.js — companion

jsdom suite pinning v0.96 the compact leaderboard screen and PvP timer UI
hooks.

- Compact rows with points and tooltips; the sort tab switches between
  experience / kill rate / economy.
- An AI-bots fallback notice shows when the server has no human players.
- Compact layout plus PvP timer UI hooks are pinned in CSS/source.

Gotchas: mocked API with empty-roster branch; fs/CSS assertions for the PvP
hooks.
