#!/usr/bin/env python3
"""Set up the Integral Lab blueprint catalog for energy, plasma and Gauss guns.

The lab is the only source for the 13 energy/plasma/Gauss weapons: every one is
sold as a one-use blueprint for army tags plus reputation in an interest
circle. This pass:
  * removes those ready weapons from every shop stock;
  * removes the two old training offers (plasma pistol, gauss magnum);
  * removes direct weapon drops from mob tables;
  * adds the missing 8 recipes and all 13 notebook scroll items;
  * writes data/lab-blueprints.json with price, guild and reputation gates;
  * writes the missing RU/EN recipe and scroll strings.

Run after `scripts/add-gauss-energy-weapons.py` and before
`scripts/gen-notebook-blueprints.py`.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"

# id, tier, required character level, series, guild, reputation gate
LAB_WEAPONS = [
    ("energy_pistol", 2, 8, "energy", "diy_guild", 10),
    ("plasma_carbine", 3, 11, "plasma", "diy_guild", 15),
    ("gauss_scout", 3, 9, "gauss", "free_stalkers", 15),
    ("energy_rifle", 4, 13, "energy", "diy_guild", 20),
    ("gauss_rifle", 4, 11, "gauss", "free_stalkers", 20),
    ("plasma_repeater", 5, 15, "plasma", "diy_guild", 25),
    ("gauss_marksman", 5, 14, "gauss", "free_stalkers", 25),
    ("energy_marksman", 6, 17, "energy", "diy_guild", 30),
    ("gauss_magnum", 6, 16, "gauss", "free_stalkers", 30),
    ("plasma_pistol", 7, 20, "plasma", "diy_guild", 35),
    ("plasma_cannon", 8, 22, "plasma", "diy_guild", 40),
    ("fusion_lance", 8, 22, "plasma", "diy_guild", 40),
    ("gauss_annihilator", 8, 22, "gauss", "free_stalkers", 40),
]

MISSING_RECIPES = {
    "energy_pistol": [
        ("energy_cell", 1),
        ("electronics", 1),
        ("scrap_metal", 4),
        ("leather", 2),
    ],
    "plasma_carbine": [
        ("energy_cell", 1),
        ("electronics", 2),
        ("steel_ingot", 4),
        ("leather_medium", 1),
    ],
    "energy_rifle": [
        ("energy_cell", 2),
        ("electronics", 2),
        ("steel_ingot", 5),
        ("leather_medium", 2),
    ],
    "plasma_repeater": [
        ("energy_cell", 2),
        ("electronics", 3),
        ("steel_ingot", 6),
        ("leather_medium", 2),
        ("polymer", 2),
    ],
    "energy_marksman": [
        ("energy_cell", 3),
        ("electronics", 4),
        ("steel_ingot", 8),
        ("leather_medium", 3),
    ],
    "gauss_scout": [
        ("rare_crystal", 1),
        ("steel_ingot", 4),
        ("electronics", 2),
        ("leather_medium", 2),
    ],
    "gauss_rifle": [
        ("rare_crystal", 1),
        ("steel_ingot", 6),
        ("electronics", 3),
        ("leather_medium", 2),
    ],
    "gauss_marksman": [
        ("rare_crystal", 1),
        ("steel_ingot", 8),
        ("electronics", 3),
        ("leather_medium", 3),
        ("polymer", 2),
    ],
}


def load(name: str):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def save(name: str, payload) -> None:
    (DATA / name).write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def rounded_price(weapon_price: int) -> int:
    return max(50, int(round(weapon_price * 0.5 / 50.0)) * 50)


def main() -> None:
    items_doc = load("items.json")
    recipes_doc = load("recipes.json")
    shops_doc = load("shops.json")
    training_doc = load("training.json")
    mobs_doc = load("mobs.json")
    ru = load("i18n/ru.json")
    en = load("i18n/en.json")

    items = items_doc["items"]
    by_id = {item["id"]: item for item in items}
    recipes = recipes_doc["recipes"]
    recipe_by_id = {recipe["id"]: recipe for recipe in recipes}

    lab_ids = [row[0] for row in LAB_WEAPONS]
    lab_set = set(lab_ids)
    recipe_ids = {f"craft_{wid}" for wid in lab_ids}

    def add_i18n(key: str, ru_value: str, en_value: str) -> None:
        ru[key] = ru_value
        en[key] = en_value

    offers = []
    for weapon_id, tier, gate, series, guild_id, reputation in LAB_WEAPONS:
        weapon = by_id[weapon_id]
        assert weapon["type"] == "weapon", weapon_id
        assert weapon["level"] == tier, f"{weapon_id}: tier mismatch"
        assert weapon["requirements"]["level"] == gate, f"{weapon_id}: gate mismatch"
        recipe_id = f"craft_{weapon_id}"
        scroll_id = f"recipe_{weapon_id}"

        if recipe_id not in recipe_by_id:
            inputs = MISSING_RECIPES[weapon_id]
            recipe = {
                "id": recipe_id,
                "nameKey": f"recipe.{recipe_id}.name",
                "descriptionKey": f"recipe.{recipe_id}.desc",
                "requirements": {"level": gate},
                "inputs": [{"itemId": item_id, "qty": qty} for item_id, qty in inputs],
                "output": {"itemId": weapon_id, "qty": 1},
                "craftTime": 60,
            }
            recipes.append(recipe)
            recipe_by_id[recipe_id] = recipe
        else:
            recipe = recipe_by_id[recipe_id]
            recipe["requirements"] = {"level": gate}
        recipe.setdefault("starter", False)

        weapon_ru = ru.get(f"item.{weapon_id}.name", weapon_id)
        weapon_en = en.get(f"item.{weapon_id}.name", weapon_id)
        weapon_desc_ru = ru.get(f"item.{weapon_id}.desc", "")
        weapon_desc_en = en.get(f"item.{weapon_id}.desc", "")
        add_i18n(
            f"recipe.{recipe_id}.name",
            f"Собрать: {weapon_ru}",
            f"Craft: {weapon_en}",
        )
        add_i18n(
            f"recipe.{recipe_id}.desc",
            weapon_desc_ru or f"Одноразовый чертёж лаборатории: {weapon_ru}.",
            weapon_desc_en or f"Integral lab one-use blueprint: {weapon_en}.",
        )
        add_i18n(
            f"item.{scroll_id}.name",
            f"Чертёж: {weapon_ru}",
            f"Blueprint: {weapon_en}",
        )
        add_i18n(
            f"item.{scroll_id}.desc",
            f"Одноразовый чертёж научной лаборатории «Интеграл». Позволяет собрать «{weapon_ru}» один раз.",
            f"One-use Integral research laboratory blueprint. Lets you craft {weapon_en} once.",
        )

        scroll = by_id.get(scroll_id)
        rarity = "epic" if tier >= 7 else "rare" if tier >= 4 else "uncommon"
        if scroll is None:
            scroll = {
                "id": scroll_id,
                "type": "recipe",
                "recipeId": recipe_id,
                "nameKey": f"item.{scroll_id}.name",
                "descriptionKey": f"item.{scroll_id}.desc",
                "icon": "📜",
                "iconImage": f"/assets/icons/loot/scroll_{weapon_id}.png",
                "price": 1,
                "weight": 0.1,
                "rarity": rarity,
                "requirements": {"level": gate},
                "durability": 1,
                "tags": ["recipe", "one_shot", "lab"],
            }
            items.append(scroll)
            by_id[scroll_id] = scroll
        else:
            scroll["recipeId"] = recipe_id
            scroll["requirements"] = {"level": gate}
            scroll["rarity"] = rarity
            scroll["iconImage"] = f"/assets/icons/loot/scroll_{weapon_id}.png"
            tags = list(scroll.get("tags") or [])
            for tag in ("recipe", "one_shot", "lab"):
                if tag not in tags:
                    tags.append(tag)
            scroll["tags"] = tags

        offers.append({
            "itemId": scroll_id,
            "recipeId": recipe_id,
            "weaponId": weapon_id,
            "tier": tier,
            "priceMoney": rounded_price(int(weapon["price"])),
            "guildId": guild_id,
            "reputation": reputation,
            "series": series,
        })

    # Cleanup: the lab is the only source for these weapons.
    for shop in shops_doc["shops"]:
        shop["stock"] = [
            entry for entry in shop.get("stock", []) if entry.get("itemId") not in lab_set
        ]

    training_doc["offers"] = [
        offer for offer in training_doc.get("offers", [])
        if offer.get("recipeId") not in recipe_ids
    ]

    for mob in mobs_doc["mobs"]:
        loot = mob.get("loot")
        if not loot:
            continue
        for bucket in ("guaranteed", "rare"):
            entries = loot.get(bucket)
            if isinstance(entries, list):
                loot[bucket] = [
                    entry for entry in entries
                    if entry.get("itemId") not in lab_set
                    and entry.get("itemId") not in {f"recipe_{wid}" for wid in lab_ids}
                ]

    save("items.json", items_doc)
    save("recipes.json", recipes_doc)
    save("shops.json", shops_doc)
    save("training.json", training_doc)
    save("mobs.json", mobs_doc)
    save("i18n/ru.json", ru)
    save("i18n/en.json", en)
    save("lab-blueprints.json", {"version": "1.0", "offers": offers})
    print(
        f"lab blueprints: {len(offers)}; recipes: {len(recipes)}; "
        f"items: {len(items)}; training offers: {len(training_doc['offers'])}"
    )


if __name__ == "__main__":
    main()
