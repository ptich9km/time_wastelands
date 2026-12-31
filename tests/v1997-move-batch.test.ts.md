# v1997-move-batch.test.ts

Pins the v1.99.7 batched multi-step move (`movePath` engine action).

- A whole walk applies in one action: final hex, per-step AP deducted, route
  published as `movePath` (start hex first) with `moveSeq` bump, one log entry.
- AP exhaustion mid-path stops the walk with a partial ok state.
- Zero affordable steps, an occupied hex or a non-adjacent step reject the
  action and leave the player unmoved.
- Single `move` still works and records no route.
