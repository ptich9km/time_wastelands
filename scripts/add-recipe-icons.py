#!/usr/bin/env python3
"""Point every one-use recipe item at its squared-paper blueprint icon.

Each scroll icon is a notebook page with a pen sketch of the output item, so
the path is derived from the recipe's output id:
`/assets/icons/loot/scroll_<outputItemId>.png`. The PNGs themselves are built by
`scripts/gen-notebook-blueprints.py`.
"""

import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"


def main():
    items_payload = json.loads((DATA / "items.json").read_text(encoding="utf-8"))
    recipes_payload = json.loads((DATA / "recipes.json").read_text(encoding="utf-8"))
    recipes = {recipe["id"]: recipe for recipe in recipes_payload["recipes"]}
    changed = 0
    for item in items_payload["items"]:
        if item["type"] != "recipe":
            continue
        recipe = recipes.get(item.get("recipeId"))
        if not recipe:
            raise SystemExit(f"recipe item {item['id']} points at an unknown recipe")
        target = f"/assets/icons/loot/scroll_{recipe['output']['itemId']}.png"
        if item.get("iconImage") != target:
            item["iconImage"] = target
            changed += 1
    (DATA / "items.json").write_text(
        json.dumps(items_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print("recipe icons set:", changed)


if __name__ == "__main__":
    main()
