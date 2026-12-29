# stealth.ts

v0.66 stealth approach for assassination missions: enemies start unaware, each
has an aggro radius, crouching halves it. The engine only asks for the radius;
numbers live here so start, waves and client overlay share one contract.

- `STEALTH_NOISE_RADIUS = 6` — gunfire/explosions wake mobs within this radius.
- `aggroRadiiForMob(mob)` — base = clamp(ceil(attack.range) + 1, 2..7) (a cap so
  a sniper cannot watch the whole 32×16 field); crouch = ceil(base/2), min 1.
- `detectionRadius(mob, position)` — standing vs crouched active range.
- `markMobUnaware(mob, def)` — sets `aware = false` plus both radii on a fresh
  participant.
- `markStealthEnemies(participants, mobs)` — initializes every enemy-side mob;
  ally NPCs are skipped.
- `alertStealthMobs({participants, center, targetId?, radius?})` — a loud action
  wakes the direct target and everyone in radius of the actor **or** of the
  target's hex (psi/support stay silent); dead and already-aware mobs are
  skipped. The second center (v1.95) stops distant guards around the victim
  from sleeping through a long-range shot.

Mutates `Participant.aware`; `waves.ts` re-applies `markMobUnaware` per wave so
each room's guards start unalarmed.
