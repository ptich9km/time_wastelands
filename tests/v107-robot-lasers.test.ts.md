Pins robot laser abilities: data and telegraph resolution in the engine.

- Data: every robot mob has a laser profile with localized keys; chassis variations follow the robot race contract.
- Telegraph: a line telegraphs one turn ahead and stepping off the line avoids the beam; a target that stays is hit; same-side robots are ignored; an obstacle breaking line of sight before firing causes a miss.
- Piercing (STM32) hits two targets on the line, non-piercing stops at the first; a short-beam cooldown follows firing before telegraphing again; the Integral laser stays visible one turn then fires; the aimed shot telegraphs and damages the whole line; active laser telegraphs per side cap at two.

Fixtures: pure engine (runEnemyTurn) with fs-loaded data/i18n in `beforeAll`; `mobNpcApMax` for NPC AP; no DB.
