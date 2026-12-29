Pins flat perk bonuses in the pure battle engine plus a perk-build simulation harness.

- armor_bonus_flat feeds armorAbsorb (base +10 acts as a higher base), protects the player against mob turns, and does not apply to mobs.
- initiative_bonus_flat adds to starting AP.
- A 1v3 simulation with five perks runs without crashing (smoke check over the pure engine with injected fighters).

Fixtures: :memory: DB + fs-loaded data via `beforeAll`; no HTTP server. Gotcha: NPC AP comes from `mobNpcApMax`, not the player formula.
