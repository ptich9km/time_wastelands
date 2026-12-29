Pins character creation: stat allocation, gender, portraits and persistence.

- Default reference build when stats are omitted; custom allocation stored with HP/AP derived from endurance; the stat total, ranges and integer rules are enforced; the maximum single-stat investment is accepted.
- Gender and portrait validation (unknown or opposite-gender portrait ids rejected); a cropped custom photo must be a 128px PNG.
- The allocation survives levelling; the created character persists with allocation and starter kit.

Fixtures: :memory: DB, `applyLevelUp`, fs-loaded data. No HTTP server - entity-level tests.
