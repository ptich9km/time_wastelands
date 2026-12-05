# Current state

Updated: 2026-12-05
Branch: `master`
Last pushed commit: `6a929ec` (`docs: record v0.8 pushed state`)
Pending commit: v0.9 armor set tiers, compact workbench, quest-tracker focus (see journal).

## Closed

- All six robot atlases are animated; art queue is empty.
- Player armor animation is wired through `playerSpriteDir(gender, armorClass)`.
- 15 music tracks are converted and the weighted shuffle player is active.
- Faction oath quests, quest-chain navigation and quest availability filters are implemented.
- The right rail is persistent across in-game menus.
- README and stale art notes were corrected.
- Profession bonuses are honest: Stalker dodge, Psionik psi power, Trader +15 HP, signed effect text.
- Inventory weight is real, shown in kg, and above 50% load it reduces battle AP.
- Character doll shows totals, greens buffed values and gives a 2 s-delayed breakdown tooltip.
- Scenario-master events no longer promise dead battles: faction call and hard job are real solo fights; caravan template removed until real caravans spawn; legacy fake rows expire on poll.
- Solo mine bosses now spawn lazily (one global boss, 90-minute interval) without the co-op lobby.
- Caravan intercept buttons appear on roads, not only in cities; caravan battles draw a truck and level-7+ escorts include a leader.
- New characters start with 1 perk point; Steel Skin and other perk armor now appear on the paper doll.
- Level-ups grant 5 free stat points; the sheet shows descriptions, free points and + buttons; item `statBonuses` feed the green breakdown.
- Bank deposits/withdrawals accept partial stack quantities and preserve ammo rounds.
- Quest objectives show target names and locations; explore quests no longer say only «доберитесь».
- Language buttons are limited to auth/character-select; stat spending now updates the shell's cached character.
- Armor sets use 3/4/5-piece tiers with per-set thematic stats; quality scales only AP/stat (+1, cap +2), while per-piece armor keeps its 1.00/1.15/1.30/1.50 multiplier.
- The workbench is compact: recipes are collapsed, armor is grouped by set, and hover shows the 3/4/5 bonus preview; craft stays inside the expanded card.
- Clicking a quest in the right rail opens the quest log on the owning tab, highlights the card and scrolls to it once.
- The skills panel now sits directly under the character dashboard instead of below the tall inventory, so it is visible without hunting.

## Next

1. Robot laser mechanic: telegraphed line, one-turn delay, 2–3 turn cooldown, short direct shot while cooling down.
2. Non-city interactive hotspots.
3. Client `strict` / JSDoc backlog.
4. Lint/CI and HTTPS git credentials.
5. Recalculate old saved characters after profession HP changes if needed.

## Known issues

- HTTPS push fails through the VS Code credential helper; SSH push works.
- An old load-test server may still run on `127.0.0.1:3101` with `/tmp/opencode/loadtest2.log`. It is separate from the game on `:3000`.
- `tsx watch` can die if it restarts while `data/quests.json` and `server/schemas/quests.ts` are temporarily inconsistent. Restart by touching `server/index.ts`.
- `npm run validate-data` prints 10 expected non-fatal `levelRange` warnings; do not “fix” them without a separate balance task.
- Set HP/AP and dodge live in the `GET /api/character` reply and the battle participant; they do not rewrite `characters.hp_max/ap_max`, so out-of-battle rest still caps at the persisted maximum. Set dodge applies to mob attacks, not PvP shots.
- `README.md` is a high-level overview, not an exhaustive spec; executable code and tests win.
