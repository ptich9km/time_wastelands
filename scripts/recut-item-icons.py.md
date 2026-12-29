# recut-item-icons.py

Rebuilds `client/assets/icons/equipment/` at 96x96 (gear screen contract:
96 px doll slots, 88 px inventory cells):

- Weapons/armor/launchers/gauss/backpacks whose source atlas still exists in
  `import/` are genuinely re-cut (real downscale detail); energy/plasma sheets
  use fringe-only despill (full despill punches holes in violet cores).
- Icons without a source sheet (10 loot icons) are upscaled 32 -> 96 with
  Lanczos + light unsharp — no invented detail.
- Missing source sheets (e.g. deleted on another PC) silently fall through to
  the upscale path; check `--report` before assuming a re-cut happened.

- Flags: `--report` (sizes only), `--dry-run`, `--only recut|upscale|all`.
- Re-cut names also go through `art_extraction/tools/thicken_icons.py`.
- Does NOT touch recipe blueprint icons (`gen-notebook-blueprints.py` owns
  those).
- Idempotent: icons already at 96x96 are left alone.
