# cut-profession-armor-atlas.py

Cuts a Qwen profession-armor sheet into 96x96 runtime icons named
`<set>_<slot>.png` (head/torso/jacket/legs/boots) in
`client/assets/icons/equipment/` (default `--out`).

- Usage: `cut-profession-armor-atlas.py <image> --sets id1,...,id6
  [--layout slots|rows] [--canvas 96] [--figure-h 88]`; exactly 6 set ids
  required.
- `slots` layout: 6 columns = sets, 5 item rows (rows found by alpha
  projection with a small gap merge). `rows` layout: 6 set rows, split at
  projection minima near equal boundaries (long coats may touch neighbours).
- Per row the smallest column gap that yields six figures is chosen, so split
  boots and close jackets both work.
- Chroma handling: corner-median key + fringe-only magenta despill via the
  imported `sprite_tools` module.
- Stateless one-shot cutter; overwrites output icons; idempotent.
