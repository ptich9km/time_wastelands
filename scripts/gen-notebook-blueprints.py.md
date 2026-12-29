# gen-notebook-blueprints.py

Generates squared-paper blueprint icons for recipes (step 2 of the content
pipeline: after `setup-trade-basis.py`, before `recut-item-icons.py`).
A blueprint is a torn notebook page with a ballpoint-pen sketch derived from
the output item's runtime icon — every one-shot scroll gets its own page.

- Outputs: `client/assets/icons/sketches/<itemId>.png` (96x96 ink sketch per
  recipe output), `client/assets/icons/loot/scroll_<outputId>.png` (96x96 page
  per one-shot recipe), `client/assets/craft/notebook_paper.png` (256x256
  tileable paper background); updates `data/items.json` `iconImage` to match.
- Deletes the four retired shared parchment icons (`scroll_uncommon/rare/
  epic/blueprint.png`) once unreferenced.
- Fails if a recipe item references an unknown recipe.
- Deterministic (hash-seeded per id) and idempotent; rerun after adding
  recipes or changing an output icon.
