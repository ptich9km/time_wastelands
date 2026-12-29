Pins combat classes: damage types, armor resistances and weapon families in the engine.

- Data setup: pellets, rail ammo, energy family tags and DR/ER/RR armor exist; weapon AP/reload fields normalize to battle.json category costs.
- Typed damage: energy weapons check ER, physical check DR; plasma splits into physical+energy hitting both defenses; spore-humanoid attacks use radiation resistance.
- Shotguns: pellet spread with close bonus out to two hexes, long-range penalty, cone spill, and a strong limb-break chance.
- Gauss/energy/MG: uncharged Gauss deals half damage and uses rail ammo; laser and plasma heat differently and laser pierces ER; machine guns suppress, launchers do not; legacy HMGs count as MGs; uncharged shots log and aim consumption stays on charged shots; reselecting the same ammo never refreshes heat, switching clears overheat; overheat persists to the next turn and forced reload returns fallback rounds.
- Regressions: forced crit on a shotgun miss never spills; cone spill takes target DR and low plasma damage is not inflated per component.

Fixtures: pure engine with fs-loaded data/i18n (`beforeAll`); no DB or server.
