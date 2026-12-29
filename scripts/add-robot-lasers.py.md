# add-robot-lasers.py

v1.07: gives every robot-tagged mob the telegraphed `laser` ability (beam line
fired at the end of the next turn) plus a short direct shot while the beam
cools down. Per-chassis profiles (range, damage multipliers, cooldown, width,
charge rounds, pierce, markTarget) come from art_extraction/22 section 8;
unknown robots get a compact default profile.

- Outputs: `data/mobs.json` (rebuilds each robot's `abilities`, preserving all
  non-laser abilities), `data/i18n/{ru,en}.json` (laser keys, overwritten).
- Idempotent: any existing `laser` ability is replaced with the current
  profile, so re-runs stay in sync with the table.
- Telegraphed (`telegraph: true`); the client renders the beam from the
  telegraph data, not log text.
