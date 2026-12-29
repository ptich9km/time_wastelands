Pins out-of-battle recovery endpoints: rest, hospital heal and consumable use.

- Rest works only in a city, pays a percentage of hp_max, enforces a cooldown with remaining seconds, refuses full HP without spending the cooldown.
- Heal fills HP and charges `max(5, missing HP)`; money and location guards return structured errors.
- `use`: medkit restores HP and decrements the stack; full HP / non-consumable / no-heal-effect refusals leave state untouched; psi kit restores psi only out of battle.

Fixtures: port-0 Fastify (character+inventory routes), :memory: DB.
