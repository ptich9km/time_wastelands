# battle-result.js

Full-screen battle result overlay (victory / defeat / fled). The death intro is the first phase of the defeat result, not a separate screen.

- `showBattleResult(container, params)` → `{ destroy() }`. Params: `{ result, rewards?, items?, cityName?, hpMax?, returnKey?, onReturn }`. Appends `.battle-result-overlay` to `container`.

Per result:
- `victory`: XP line, loot grid (duplicate loot stacked into one `×N` row per item), optional `overflow` note (items lost to a full backpack), level-up block (`newLevel`, stats note). Plays `audio.playVictory()`.
- `defeat`: death intro line + `defeat-pending` overlay class; wake-up city, money lost, and HP-after (always 1/hpMax). Plays `audio.playDefeat()`.
- `fled`: static text only.

Return button is disabled during the intro: `INTRO_DELAY_MS` (1000) for defeat, `FADE_MS` (500) otherwise, then enabled. `returnKey` overrides the button i18n key; `destroy()` clears timers and removes the overlay.

Gotchas:
- Item names resolve from `params.items` (catalog passed in) — no fetch here; unknown ids render raw.
- `rewards.loot`/`overflow` are `{ itemId, qty }`; both are summed by id before display.
- The overlay is appended, not replacing children — the battle screen stays underneath until `onReturn`/`destroy`.
