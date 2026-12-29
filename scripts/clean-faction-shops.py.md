# clean-faction-shops.py

Removes foreign-faction weapons/throwables from faction base shop stock: each
faction base may only sell weapons tagged `faction:<owner>`; untagged
improvised and legacy guns stay. `zarya_shop` is the neutral central city and
keeps no faction-tagged weapons at all.

- Inputs: `data/shops.json`, `data/items.json`.
- Output: `data/shops.json` (stock rows filtered).
- `--check` mode: prints what would be removed without rewriting the file.
- Idempotent: a second run removes nothing.
- Shops not listed in `SHOP_FACTION` are skipped entirely.
- Useful after content passes that append whole weapon lines to shared shops.
