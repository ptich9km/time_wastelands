Pins NPC explosives: munitions generation, AI timing and telegraph resolution.

- Generation: rats get no explosives, human NPCs get grenades by level, bosses get infinite ammo; launcher owners hold finite rockets while data mobs stay safe.
- Timing: no grenade on round 1 but yes on round 2 in range; two throws plan when two charges and AP exist, with spread target hexes; two rocket shots need two rockets plus shot+reload+shot AP; one active explosive telegraph per side with cooldown.
- Resolution: the throw skips when a squadmate stands in the blast; a round-2 grenade damages everyone in the 3x3 area (NPC blasts hurt their own team); two planned throws resolve next turn spending both charges; two rockets resolve with reload cost; molotov leaves a burn area at the epicenter; boss infinite ammo is unchanged while finite NPC ammo drops as loot.

Fixtures: pure engine (decideMobAction/runEnemyTurn/buildMobParticipant) with fs-loaded data/i18n in `beforeAll`; no DB.
