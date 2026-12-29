Pins the medic heal multiplier across every healing path.

- The medic profession data carries heal_mult 1.3.
- Rest restores floor(hp_max x 0.3 x heal_mult); the out-of-battle medkit heals floor(20 x heal_mult); medicine skill and heal_mult stack as floor((20 + bonus) x heal_mult).
- In-battle medkit use applies heal_mult; without a profession the heal is unchanged.

Fixtures: port-0 Fastify (character+inventory routes) for API paths plus the pure engine for in-battle use; :memory: DB.
