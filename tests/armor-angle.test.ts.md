# armor-angle.test.ts — companion

Server-side battle suite pinning the v0.2-A2 armor-angle mechanic: attacker
facing, `getArmorAngle` and angle-scaled `armorAbsorb`.

- Facing classification: front/side/back from hex direction diff, point-blank
  (same hex) counts as front, distant attacks fall back to pixel-angle estimate.
- Angle multipliers from `battleConfig.armor.angleMult` (front 1.0 / side 0.8 /
  back 0.6) applied after the diminishing formula; low base armor skips it.
- Through `applyAction`: movement updates facing, back hits penetrate armor and
  deal more damage; `runEnemyTurn` mobs use the same angle rules against the
  player.

Fixtures: real game data loaded from `data/` via `loadGameData` (fs) and real
i18n; the engine is exercised purely in memory, no DB. Gotcha: expected
numbers (65 front) encode the diminishing curve — balance changes here are
breaking.
