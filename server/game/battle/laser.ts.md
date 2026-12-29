# laser.ts

v1.07 robot laser geometry: a lethal beam is telegraphed as a line of hexes and
the player has one turn to step out or break LOS.

- `LaserPathParams`, `LaserPath { axis, path }` — axis is the central beam line
  starting one hex in front of the robot; path is axis plus width expansion
  (excluding the shooter).
- `buildLaserPath(params)` — walks cube-space direction from `from` toward `to`:
  non-piercing beams stop at the target, piercing ones continue to `range`;
  blocking-LOS obstacles cut the line early (the client never draws a beam
  through a wall), out-of-map and duplicate hexes are skipped. Width expands by
  neighbor rings; output order is deterministic (axis first, then expansion by
  key).
- `LASER_MARK_MULT = 1.25` — Orange Pi mark: the next laser deals ×1.25 to a
  marked target.

Pure geometry, consumed by the engine (firing + telegraphs) and the AI; the
client renders the axis/path from the state.
