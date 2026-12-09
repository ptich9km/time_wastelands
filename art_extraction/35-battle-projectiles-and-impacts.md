# Battle projectiles, tracers and ground impacts (v0.37)

The battle already had hit flashes and floating numbers, but every shot looked
instant: a rocket used the machine-gun sound, no projectile crossed the field,
and nothing stayed on the ground. This document records the effect model and
the implementation, so the next weapon family is a profile, not a new renderer.

No raster atlas is required. The effects are inline SVG/CSS driven by the
battle log; they scale with `hexSize`, work on the 16×8 Arena and the 32×16
field, and do not add image downloads to the client.

## Layer model

Modern projectile VFX use the same small kit of layers. We keep four of them:

| Layer | Job | Implementation |
| --- | --- | --- |
| Hot core | brightest point, collision readability | small white/orange SVG circle |
| Halo / body | colour and size | second circle with `drop-shadow` filter |
| Streak / trail | sense of speed | `line` from shooter to target with `stroke-dasharray` and `tracer-fade` |
| Cast flash + impact | start and end readability | muzzle circle at the shooter, impact group at the target |
| Scorch / burn | persistent ground memory | `fx-scorch`, `fx-burn-spot`, `fx-bullet-hole` groups |

The blast is a separate transient layer: one polygon per hex inside the radius
plus an expanding ring and a hot core. Persistent soot dots are deliberately
small; seven full-size craters read as one black blob and hide the battlefield.

## Techniques used

- **CSS opacity/transform keyframes** for fades, the blast ring and the muzzle
  flash. These are compositor-friendly; no layout is touched.
- **JavaScript `requestAnimationFrame`** for projectile motion. It gives an
  exact flight duration (returned to the caller so the impact sound can be
  scheduled) and a parabolic arc for grenades/flares. SMIL `animateMotion` was
  avoided: support is inconsistent and the battle already has a frame loop.
- **`stroke-dasharray` + `stroke-dashoffset`** for the melee slash and the
  dashed rocket/grenade trail.
- **Log metadata, not text matching**, decides what to draw:
  `meta.shot`, `meta.throw`, `meta.flare`, `meta.blast { center, radius, kind }`.
  The client never guesses an explosion from a translated sentence.
- **Separate SVG overlay** (`.battle-fx-layer`) because `hex-render.draw()`
  rebuilds the map SVG on every WS update. A projectile in flight must survive
  that rebuild.

## Profiles

`client/js/battle/weapon-effects.js` is the single mapping:

| Kind | Weapons | Flight | Arc | Trail | Impact |
| --- | --- | --- | --- | --- | --- |
| `bullet` | pistols, rifles, SMG, MG | 150 ms | none | warm line | small hole + ring |
| `shotgun` | shotgun tag | 130 ms | none | three lines | three pellets |
| `sniper` | sniper category | 180 ms | 0.02 | bright line | hole |
| `gauss` | `gauss` tag | 130 ms | none | cyan beam | cyan burn |
| `laser` | energy, not plasma | 120 ms | none | red beam | red burn |
| `plasma` | energy + `plasma` id | 240 ms | 0.03 | green orb/beam | green burn |
| `flare` | flare category | 300 ms | 0.12 | orange line | flash + one-hex flare area |
| `rocket` | `launcher`/`rocket` tag | 430 ms | 0.06 | dashed smoke | scorch + one-hex blast |
| `grenade` | `throw` log entry | 540 ms | 0.3 | dashed arc | scorch + one-hex blast |
| `melee` | melee category | 170 ms | none | slash arc | slash mark |

Flight time is also the delay before the damage number, hit flash and impact
sound. This is why a rocket no longer shows “122” at the muzzle.

## Server contract

- A launcher is a weapon with the `launcher` or `rocket` tag. The heavy
  category alone is not enough: machine guns are heavy too.
- A direct rocket hit uses the normal shot damage. `applyRocketBlast` then
  damages every other participant within `specialWeapons.rocketBlast.radius`
  (default 1) for `neighborDamageMult` (default 0.5).
- A ground shot puts the epicentre on the clicked hex and includes the centre.
- A miss does not deal blast damage, but the client still draws the projectile
  and a ground impact mark.
- Grenades already use the throw path with radius 1; the server now writes
  `meta.blast` so the client can draw the same area overlay.
- Launchers have `charges: 1` and `burst: 1`: one rocket per magazine, then the
  normal reload action.

## Sound

`client/js/audio.js` maps the same profile names to synthesized sounds:

- `rocket` — launch thump + exhaust whoosh; the explosion is played when the
  projectile lands.
- `laser` — high descending saw; `plasma` — rising sine + band-pass noise.
- `gauss` — high-pass crack.
- `flare` — pop + sizzle.
- `playExplosion` — low noise/tone boom; `playImpact` — small laser/plasma/Gauss
  ground tick.

There are no new MP3 samples. The existing CCO firearm/reload samples stay for
ballistic guns; special weapons use the WebAudio synth already in the project.

## References

- boltgolt/boltobserv, grenade and effects rendering: DOM layers, SVG trail
  paths and CSS projectile motion.
- ICS MEDIA, “SVG animations for Modern UI”: CSS vs SMIL vs Web Animations API.
- Coherent Labs, “SVG Animations: Vector Motion and Effects”: animate opacity
  and transforms, avoid geometry changes per frame.
- openyamm, “Projectile VFX investigation”: hot core / halo / streak / shed /
  cast flash / impact / scorch layer breakdown.

## Optional raster atlas (only if the procedural look is not enough)

If a future order asks for bitmap projectile frames, request a **game VFX
sprite sheet**, not an illustration:

- 2048×2048 PNG, flat magenta `#FF00FF` chroma key, fixed 4×4 grid.
- Four rows: bullet tracer, rocket with exhaust, plasma orb, grenade with pin.
- Each cell: hot white core, coloured halo, short axial streak; no text, no
  labels, no shadows, no grid lines, no thin wires.
- Chunky silhouettes that survive 32×32 and 64×64; the runtime currently uses
  SVG, so a raster sheet is optional.

The procedural implementation is in `client/js/battle/hex-render.js`
(`tracer`, `impact`, `blast`), `client/js/battle/weapon-effects.js` and
`client/css/battle.css`.
