# zones.test.ts

Vitest suite for the limb-zone damage system. Loads real `data/` game data
(fixtures: `army_pistol`, `rusty_pipe`) and i18n; injected RNG, no DB.

Covers:
- `initialZoneHp` — per-zone HP distribution;
- `applyZoneDamage` — damage routing to zones, limb-break outcomes, death when
  torso/head is emptied;
- zone effect modifiers (e.g. arms → hit penalty, legs → dodge/move penalties)
  through the formulas;
- engine integration: zone-targeted `shoot` via `applyAction`, `shootChance`
  zone penalties, and enemy-turn shots hitting player zones.

Companion suites: `engine.test.ts` (actions), `engine-enemy.test.ts` (mobs).
