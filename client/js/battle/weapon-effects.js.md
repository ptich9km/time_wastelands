# weapon-effects.js

Single mapping from weapon to its projectile/tracer profile (v0.37). The battle renderer and the audio layer both consume it, so a rocket never borrows the machine-gun tracer or sound again.

Exports:
- `EFFECT_PROFILES` — per-`EffectKind` `{duration, arc, explosive, color, label}` for bullet, shotgun, sniper, gauss, laser, plasma, flare, rocket, grenade, molotov, melee.
- `IMPACT_DECALS` / `decalFor(kind)` — impact mark art per kind.
- `weaponEffectKind(info)` — weapon category/tags → `EffectKind`; this is the shared classification both layers call.
- `effectProfile(kind)` — profile lookup with a bullet fallback.

Pure data + pure functions; adding a weapon family means extending the kind union and its profile, then the renderer/audio pick it up automatically.
