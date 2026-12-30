# Battle UX reference (player measurements)

The player measures UI elements with a ruler and dictates the targets. This
file is the source of truth for battlefield scale and HUD layout. Numbers
below are from the TimeZero screenshot (`timezero_pustosh.jpg`, 1000x429)
and the player's ruler measurements.

## TimeZero reference (the approved look)

Screen: 1000x429 px screenshot (the player measured on it with a ruler).

- Hex: length (width) 7 mm, height 6 mm — roughly 37 hex columns visible
  across the screen. Hexes are SMALL; the hex is a foot tile, not a
  container.
- Character: 12 mm tall = ~2 hex heights. The sprite is anchored feet-on-hex;
  body and head overlap the two hexes above. Characters stay readable and
  large while hexes stay tiny.
- Props (trees, rocks) are bigger than a hex and overlap several cells.
- Enemy name plates with a red hp bar float directly over the field under
  each token — there is no framed enemies panel.
- Quick actions: one compact cube row along the bottom edge (WoW-style).
- Right side: compact vitals block (hp/psi numbers, body diagram), no solid
  framed panels.

## Our mapping (v1.97.2)

- v1.97.5 final rule: the battlefield fills the whole window on any screen
  (desktop / laptop / non-maximized browser), no background bands. Hex =
  max(vw/(30*sqrt(3)), vh/(rows*1.2+0.4)): at least 30 columns across the
  width AND all rows across the height are covered; overflow scrolls. Row
  pitch is 1.5 * HEX_Y_SCALE(0.8) = 1.2 hex heights — using 1.5 left a
  ~20% bottom band.
  Board height (battle.css) = `100% * ratio`, ratio = board pixel height /
  viewport height.
- Character/player/NPC sprite box: `hexSize * 2.2` (~2 hexes tall), anchored
  `y = hexSize*0.4 - size` (feet at the hex bottom edge, head ~2 rows up).
- Animated mobs: `hexSize * mobAnimation.scale * 1.7`, same anchor. Robots:
  `hexSize * 1.1 * 1.7`. Bosses: `hexSize * boss.scale * 1.4`.
- Obstacles: fir/pine `hexSize * 4.4` (~2 human heights; human = 2.2 hexes),
  other tall blockers (wall/rock/building) `2.2`, low props `1.4`,
  bush/spore mushroom `1.0` (blocks nothing — boot-high). Bottom edge sits at
  the hex bottom (`y = +0.55*hexSize - size`).
- Composition (v1.97.4): walls/barricades grow as straight lines along a hex
  axis, per-cell `rotate` aligns segments into one continuous structure
  (walls overlap at scale 1.25). Crate/rock piles vary scale/rotate/flip per
  cell (index-seeded, stable per map). Sprites rotate around the ground point.
- All battle sprites render `image-rendering: pixelated` (crisp TZ-style
  pixel-art upscale).
- Right side: no backgrounds/frames at all; ally and enemy lists are flush
  rows (margin 0, gap 0) with thin hp bars and a psi bar when the
  participant has a psi pool.

## Player directives (verbatim notes)

- "Пытаешься в гекс вписать фигуру человека, препятствия. Из-за этого гексы
  как слоны, 6 гексов на всё поле." — do NOT fit the figure into the hex.
- Hex stays at the approved 1920x1080 scale baseline at most; on smaller
  windows the board scales down (`min(100%, 940px)` cap in battle.css).
- Right panel: "никаких сплошных панелей — список друзей и список
  противников с полосками жизни, без отступов и пропусков строк".
- Dock: compact 13 mm cubes (+15% => 56 px), no framing around buttons,
  tactical lives in the character card only.
