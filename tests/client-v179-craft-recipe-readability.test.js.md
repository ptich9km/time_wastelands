# client-v179-craft-recipe-readability.test.js — companion

jsdom suite pinning v1.79 expanded recipe readability on the workbench.

- Ingredient rows spell out how many are held versus how many are wanted, in a
  large typeface.
- The card body stays compact — not a full-width column of stretched rows.

Gotchas: mocked API, i18n from disk, CSS assertions for the compact card
layout; readability rules (have/need counts, large face) are pinned.
