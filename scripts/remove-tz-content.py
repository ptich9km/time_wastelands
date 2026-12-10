#!/usr/bin/env python3
"""Remove the generated `tz_*` armour, weapons and recipe scrolls.

The 39 variant armour sets and 39 variant weapons came from the old 9-21 level
stretch. They duplicated the core sets/weapons and were removed by user request
on 10.12.2026. The source art in `import/` is human-owned and untouched; only
the generated runtime icons are deleted.

Idempotent: running it on already-clean data is a no-op.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
ICONS = ROOT / "client" / "assets" / "icons" / "equipment"


def load(name: str) -> dict:
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def save(name: str, data: dict) -> None:
    (DATA / name).write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def main() -> None:
    items_file = load("items.json")
    recipes_file = load("recipes.json")
    sets_file = load("armor-sets.json")
    shops_file = load("shops.json")
    ru = load("i18n/ru.json")
    en = load("i18n/en.json")

    removed_items = [
        item["id"]
        for item in items_file["items"]
        if item["id"].startswith("tz_") or item["id"].startswith("recipe_tz_")
    ]
    removed_recipes = [
        recipe["id"]
        for recipe in recipes_file["recipes"]
        if recipe["id"].startswith("craft_tz_")
        or recipe["output"]["itemId"].startswith("tz_")
    ]
    removed_sets = [
        entry["id"] for entry in sets_file["sets"] if entry["id"].startswith("tz_")
    ]

    items_file["items"] = [
        item for item in items_file["items"] if item["id"] not in set(removed_items)
    ]
    recipes_file["recipes"] = [
        recipe
        for recipe in recipes_file["recipes"]
        if recipe["id"] not in set(removed_recipes)
    ]
    sets_file["sets"] = [
        entry for entry in sets_file["sets"] if entry["id"] not in set(removed_sets)
    ]
    for shop in shops_file["shops"]:
        shop["stock"] = [
            entry
            for entry in shop["stock"]
            if not (
                entry["itemId"].startswith("tz_")
                or entry["itemId"].startswith("recipe_tz_")
            )
        ]

    keys: set[str] = set()
    for item_id in removed_items:
        keys.add(f"item.{item_id}.name")
        keys.add(f"item.{item_id}.desc")
        if item_id.startswith("recipe_"):
            keys.add(f"recipe.craft_{item_id[len('recipe_'):]}.name")
            keys.add(f"recipe.craft_{item_id[len('recipe_'):]}.desc")
    for recipe_id in removed_recipes:
        keys.add(f"recipe.{recipe_id}.name")
        keys.add(f"recipe.{recipe_id}.desc")
    for set_id in removed_sets:
        keys.add(f"armor_set.{set_id}.name")

    for table in (ru, en):
        for key in keys:
            table.pop(key, None)

    save("items.json", items_file)
    save("recipes.json", recipes_file)
    save("armor-sets.json", sets_file)
    save("shops.json", shops_file)
    save("i18n/ru.json", ru)
    save("i18n/en.json", en)

    deleted_icons = 0
    for path in ICONS.glob("tz_*.png"):
        path.unlink()
        deleted_icons += 1

    print(
        f"removed items={len(removed_items)} recipes={len(removed_recipes)} "
        f"sets={len(removed_sets)} icons={deleted_icons}"
    )


if __name__ == "__main__":
    main()
