# ai.test.ts

Vitest suite for `ai.ts` decisions. Loads real `data/` game data + i18n
(`actorToMob` used to build mob participants from location actors), injected
RNG, no DB.

Covers:
- aggressive archetype: close distance and attack;
- coward archetype: retreat/flee behavior;
- role abilities usage per mob role;
- shared decision rules (turn budget, LOS/range constraints);
- `findBestMoveHex` scoring;
- v1.57 smart NPC aim zones: `NPC_AIM_WEIGHTS` distribution and
  `chooseNpcAimZone` (torso-dominant).

Decisions only — application is pinned in `engine-enemy.test.ts`.
