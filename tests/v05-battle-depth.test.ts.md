Pins deeper battle mechanics in the pure engine.

- Real NPC armor absorbs a head shot (armor as absorption, not invisible HP - final damage may be 0).
- The influence system ticks poison and bleed independently and cures them.
- Psi framework: Pyrokinesis deals damage, applies burn, costs psi and starts a cooldown; a second cast during cooldown is rejected; Cure heals, Psi Shield shields, Psi Stun stuns.

Fixtures: no server; engine + fs-loaded data/i18n loaded in `beforeAll`; hand-built participants.
