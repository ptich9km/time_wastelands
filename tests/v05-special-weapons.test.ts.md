Pins special weapons (grenades, rockets, flares, energy) in the pure engine.

- Content: throwable, flare and energy families exist as data.
- Grenades damage centre plus neighbours behind LOS; rockets explode in a one-hex radius, need a reload after one shot, and a ground shot detonates at the impact hex; friendly fire applies when the blast catches the player, with the player armor skill counting.
- Smoke/flash apply effects without damage; the flare gun spends its chamber, wears the launcher, trains the skill, applies psi-firearm penalties and stuns on flash; the normal shoot path is rejected for it.
- Fire persists on the hex and ticks occupants, including a directly hit target that leaves; burn ticks at the start of the enemy turn; three energy shots trigger overheat.

Fixtures: engine-only with fs-loaded data/i18n (`beforeAll`), hand-built states, `mobNpcApMax` for NPC AP.
