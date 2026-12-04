# Current state

Updated: 2026-12-04
Branch: `master`
Last pushed commit: `7bf33a4` (`feat(game): add faction oaths, quest filters and weighted soundtrack`)
Pending commit: v0.8 progression, quest targets, honest events, solo bosses, caravans, bank stacks and language fixes (see journal).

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
- `README.md` is a high-level overview, not an exhaustive spec; executable code and tests win.
