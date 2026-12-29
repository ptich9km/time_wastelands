Pins the unified NPC stat system (NPCs use the player formulas).

- Data mobs: every HP reading stays consistent with hpBonus; AP derives from END with the player formula; END is assigned by level band and combat role.
- Battle participants build with derived HP/AP; elite/golden multipliers keep HP and hpBonus consistent; patrol, mission and mine scaling preserve HP curves and re-derive END/AP.
- Generated NPCs: location actors keep their old HP but derive AP from END; AI agents keep 40 + 10*level HP with derived AP.

Fixtures: :memory: DB + buildMobParticipant and all scaling helpers, fs-loaded data/i18n; no HTTP server.
