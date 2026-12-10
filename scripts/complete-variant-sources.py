#!/usr/bin/env python3
"""v0.38: finish the generated variant sets: prices, recipes and drops.

The 234 `tz_l*` items (39 armour sets + 39 weapons) were generated on the old
9-21 curve and later folded into tiers 6-8. Armour stats were normalized by
`normalize-variant-armor.py`; this script completes the rest of the content:

  * prices: armour is priced against the base set of the same tier/class/slot;
    weapons against the base weapon median of the same category/tier, scaled by
    their damage relative to that median. Both keep the 0-8% within-tier
    premium used by the armour normalization;
  * recipes: every variant gets a recipe modelled on the base item's recipe
    (same inputs and craft time), with the variant's character gate. Inputs are
    topped up when needed so the vendor-output <= input-value invariant holds;
  * one-use scrolls: `recipe_<item>` items with the same gate, so the existing
    `rollRecipeDrops` pool can drop them from bosses/golden/ordinary mobs;
  * i18n: RU/EN recipe and scroll names/descriptions.

Idempotent: existing generated recipes/scrolls are updated in place, not
duplicated. Run after `normalize-variant-armor.py`.

    python3 scripts/complete-variant-sources.py
"""

from __future__ import annotations

import json
import re
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
VARIANT_LEVEL_RE = re.compile(r"^tz_l(\d+)_")
PREMIUM_PER_LEVEL = 0.02
SCROLL_UNCOMMON = "/assets/icons/loot/scroll_uncommon.png"
SCROLL_RARE = "/assets/icons/loot/scroll_rare.png"
SCROLL_EPIC = "/assets/icons/loot/scroll_epic.png"


def load(name: str) -> dict:
    with (DATA / name).open(encoding="utf-8") as handle:
        return json.load(handle)


def save(name: str, payload: dict) -> None:
    with (DATA / name).open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")


def vendor_sell_value(item: dict) -> int:
    mult = 0.16 if item["type"] in ("weapon", "armor", "backpack") else 1.0
    return int(item["price"] * mult * 0.5)


def average_damage(item: dict) -> float:
    damage = item.get("damage") or {}
    return (float(damage.get("min", 0)) + float(damage.get("max", 0))) / 2


def median(values: list[float]) -> float:
    if not values:
        return 0
    ordered = sorted(values)
    middle = len(ordered) // 2
    if len(ordered) % 2:
        return ordered[middle]
    return (ordered[middle - 1] + ordered[middle]) / 2


def main() -> None:
    items_file = load("items.json")
    recipes_file = load("recipes.json")
    armor_sets_file = load("armor-sets.json")
    ru = load("i18n/ru.json")
    en = load("i18n/en.json")

    items = {item["id"]: item for item in items_file["items"]}
    recipes = recipes_file["recipes"]
    recipe_by_output = {recipe["output"]["itemId"]: recipe for recipe in recipes}
    base_items = [item for item in items_file["items"] if not item["id"].startswith("tz_")]
    sets = armor_sets_file["sets"]

    # The same within-tier rank used by the armour normalization: the former
    # level order inside the current tier.
    variants = [
        (item, int(VARIANT_LEVEL_RE.match(item["id"]).group(1)))
        for item in items_file["items"]
        if item["id"].startswith("tz_l") and VARIANT_LEVEL_RE.match(item["id"])
    ]
    by_tier: dict[int, list[int]] = {}
    for item, former_level in variants:
        by_tier.setdefault(item["level"], []).append(former_level)
    rank = {
        (tier, level): index
        for tier, levels in by_tier.items()
        for index, level in enumerate(sorted(set(levels)))
    }

    def premium(item: dict) -> float:
        former = int(VARIANT_LEVEL_RE.match(item["id"]).group(1))
        return 1 + rank[(item["level"], former)] * PREMIUM_PER_LEVEL

    def base_set_for(tier: int, weight_class: str) -> dict | None:
        for entry in sets:
            if (
                entry["level"] == tier
                and entry["weightClass"] == weight_class
                and not str(entry["id"]).startswith("tz_l")
            ):
                return entry
        return None

    def ensure_recipe(item: dict, base: dict, slot_index: int | None) -> dict | None:
        recipe = recipe_by_output.get(item["id"]) or recipe_by_output.get(base["id"])
        if recipe is None:
            # Some categories have one base model without a recipe (energy).
            # Fall back to any base item of the same type/tier with a recipe.
            fallback = next(
                (
                    candidate
                    for candidate in items_file["items"]
                    if candidate["type"] == item["type"]
                    and candidate.get("level") == item.get("level")
                    and not candidate["id"].startswith("tz_")
                    and candidate["id"] in recipe_by_output
                ),
                None,
            )
            if fallback is None:
                return None
            recipe = recipe_by_output[fallback["id"]]
        template = recipe_by_output.get(base["id"]) or recipe
        target = {
            "id": f"craft_{item['id']}",
            "nameKey": f"recipe.craft_{item['id']}.name",
            "descriptionKey": f"recipe.craft_{item['id']}.desc",
            "requirements": {"level": item["requirements"]["level"]},
            "inputs": [dict(entry) for entry in template["inputs"]],
            "output": {"itemId": item["id"], "qty": 1},
            "craftTime": template.get("craftTime", 60),
        }
        # Keep the no-arbitrage invariant: the vendor value of the output must
        # not exceed the nominal value of the inputs.
        input_value = sum(
            items[entry["itemId"]]["price"] * entry["qty"]
            for entry in target["inputs"]
            if entry["itemId"] in items
        )
        while input_value < vendor_sell_value(item):
            target["inputs"].append({"itemId": "scrap_metal", "qty": 5})
            input_value += items["scrap_metal"]["price"] * 5
        merged: dict[str, int] = {}
        for entry in target["inputs"]:
            merged[entry["itemId"]] = merged.get(entry["itemId"], 0) + entry["qty"]
        target["inputs"] = [{"itemId": key, "qty": qty} for key, qty in merged.items()]
        existing = next((entry for entry in recipes if entry["id"] == target["id"]), None)
        if existing is None:
            recipes.append(target)
            recipe_by_output[item["id"]] = target
        else:
            existing.update(target)
        return target

    def ensure_scroll(item: dict) -> None:
        item_id = f"recipe_{item['id']}"
        icon = SCROLL_EPIC if item.get("rarity") == "epic" else SCROLL_RARE
        scroll = {
            "id": item_id,
            "type": "recipe",
            "recipeId": f"craft_{item['id']}",
            "nameKey": f"item.{item_id}.name",
            "descriptionKey": f"item.{item_id}.desc",
            "icon": "📜",
            "price": 1,
            "weight": 0.1,
            "rarity": "rare" if item.get("rarity") != "epic" else "epic",
            "requirements": {"level": item["requirements"]["level"]},
            "durability": 1,
            "tags": ["recipe", "one_shot"],
            "iconImage": icon,
        }
        existing = items.get(item_id)
        if existing is None:
            items_file["items"].append(scroll)
            items[item_id] = scroll
        else:
            existing.update(scroll)

    def write_i18n(item: dict) -> None:
        name_ru = ru.get(f"item.{item['id']}.name", item["id"])
        name_en = en.get(f"item.{item['id']}.name", item["id"])
        recipe_id = f"craft_{item['id']}"
        scroll_id = f"recipe_{item['id']}"
        ru[f"recipe.{recipe_id}.name"] = f"Рецепт: {name_ru}"
        en[f"recipe.{recipe_id}.name"] = f"Recipe: {name_en}"
        ru[f"recipe.{recipe_id}.desc"] = f"Изготовление: {name_ru}."
        en[f"recipe.{recipe_id}.desc"] = f"Craft: {name_en}."
        ru[f"item.{scroll_id}.name"] = f"Свиток рецепта: {name_ru}"
        en[f"item.{scroll_id}.name"] = f"Recipe scroll: {name_en}"
        ru[f"item.{scroll_id}.desc"] = "Одноразовый рецепт. Позволяет изготовить этот предмет один раз."
        en[f"item.{scroll_id}.desc"] = "A one-use recipe. Allows one craft of this item."

    created = 0
    for item in items_file["items"]:
        if not item["id"].startswith("tz_l"):
            continue
        if item["type"] == "armor":
            # Locate the variant set and the matching slot in the base set.
            variant_set = next((entry for entry in sets if item["id"] in entry["items"]), None)
            if variant_set is None:
                continue
            base_set = base_set_for(variant_set["level"], variant_set["weightClass"])
            if base_set is None:
                continue
            slot_index = variant_set["items"].index(item["id"])
            base_id = base_set["items"][slot_index]
            base = items.get(base_id)
            if base is None:
                continue
            item["price"] = round(base["price"] * premium(item))
        elif item["type"] == "weapon":
            pool = [
                candidate
                for candidate in base_items
                if candidate["type"] == "weapon"
                and candidate.get("weaponCategory") == item.get("weaponCategory")
                and candidate.get("level") == item.get("level")
            ]
            if not pool:
                pool = [
                    candidate
                    for candidate in base_items
                    if candidate["type"] == "weapon"
                    and candidate.get("weaponCategory") == item.get("weaponCategory")
                ]
            if not pool:
                continue
            base_price = median([candidate["price"] for candidate in pool])
            base_damage = median([average_damage(candidate) for candidate in pool]) or 1
            damage_ratio = min(4.0, max(0.5, average_damage(item) / base_damage))
            item["price"] = round(base_price * premium(item) * damage_ratio)
            base = next(
                (candidate for candidate in pool if candidate["id"] in recipe_by_output),
                max(pool, key=lambda candidate: candidate.get("level", 0)),
            )
        else:
            continue
        if ensure_recipe(item, base, None) is None:
            print(f"skip recipe {item['id']}: no base recipe for {base['id']}")
            continue
        ensure_scroll(item)
        write_i18n(item)
        created += 1

    save("items.json", items_file)
    save("recipes.json", recipes_file)
    save("i18n/ru.json", ru)
    save("i18n/en.json", en)
    print(f"variant sources: {created} items processed")


if __name__ == "__main__":
    main()
