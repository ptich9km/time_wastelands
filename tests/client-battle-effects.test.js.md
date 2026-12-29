# client-battle-effects.test.js — companion

jsdom suite pinning procedural battle effects: everything is generated from WS
state diffs by `detectEffects` and drawn by `hexRender` into a separate
transient layer — no atlas.

- Battlefield props: mine loot crates vs wooden obstacles, mushroom patches,
  wood-bundle forage, damage layer sized to the full wide field.
- Area/telegraph layers: fire and smoke areas with burning/flashed token
  overlays; enemy slam telegraphs; green support areas for heals; yellow
  explosive telegraphs with a highlighted epicenter; projectile metadata maps
  to grenade/molotov animations and `meta.blast` overlays with ground marks.
- Stealth: aggro ring for unaware enemies, shrunk while crouched, turned red
  once aware.
- Classification: mob bites are melee (not bullets), missed bites stay melee,
  hits classify by weapon family.
- Phantom damage suppression: an HP drop without a matching hit log draws
  nothing, armor-full-absorption shows a 0-damage hit, real hits with
  targetId+damage stay visible; a mob's own attack is not attributed to itself
  when its HP also dropped.

Gotchas: effects derive only from state diffs — no HP/log delta means no
effect by design; explosions come from `meta.blast`, never from matching
translated log text.
