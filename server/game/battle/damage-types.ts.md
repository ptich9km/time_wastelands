# damage-types.ts

v0.99 typed weapon damage: ballistic/energy/radiation defenses are separate
armor values; plasma splits per projectile.

- `DamageType` — physical | energy | radiation.
- `DamageComponent { type, share }` — one share of a hit's damage.
- `PLASMA_SPLIT` — 50/50 physical + energy.
- `weaponDamageComponents(weapon)` — plasma tag → split; energy category → full
  energy; else full physical.
- `attackDamageComponents(damageType?)` — components for ability/mob attacks
  (explicit energy/radiation, else physical).
- `energyFamilyOf(weapon)` — plasma | laser | default; laser drives the
  telegraphed beam logic in `laser.ts`.

Pure mapping helpers, no RNG. Consumed by the engine when applying armor
absorption per component.
