# add-recipe-icons.py

Points every `type: "recipe"` item at its notebook-page blueprint icon. The
path is derived from the recipe's output item id:
`/assets/icons/loot/scroll_<outputItemId>.png`.

- Inputs: `data/items.json`, `data/recipes.json`.
- Output: `data/items.json` (only `iconImage` fields rewritten).
- The PNGs themselves are built by `gen-notebook-blueprints.py`; run that
  first or the icons will 404.
- Idempotent: rows already pointing at the target path are left alone.
- Fails with `SystemExit` if a recipe item references an unknown recipe id.
