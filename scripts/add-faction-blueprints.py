#!/usr/bin/env python3
"""v0.32: faction one-shot weapon blueprints.

Faction shops do not sell ready weapons above tier 2. They sell one-use
blueprints (a `type: "recipe"` scroll) that a player buys with front tokens —
the currency earned by killing that faction's enemy — and turns into the weapon
at the workshop.

For every faction weapon of tier 3+ this script adds:
  * `craft_<weapon>` recipe with inputs sized so the vendor loop stays closed
    (`vendorSellValue(output) <= sum(input.price * qty)`);
  * `recipe_<weapon>` one-use scroll item that carries the recipe;
  * RU/EN i18n keys for both;
  * an offer row in `data/faction-blueprints.json` (token price + rep gate).

Idempotent: existing recipes/items/offers are left alone.

Run: python3 scripts/add-faction-blueprints.py
"""

import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
FACTIONS = ["soviet", "usa", "europe", "china"]
MIN_TIER = 3

# Token price and reputation gate per tier. Front tokens are earned one per
# killed patrol, so a tier-8 blueprint costs roughly a campaign of patrols.
TOKEN_PRICE = {3: 3, 4: 5, 5: 8, 6: 12, 7: 18, 8: 25}
REP_GATE = {3: 0, 4: 10, 5: 20, 6: 35, 7: 50, 8: 70}
RARITY = {3: "uncommon", 4: "uncommon", 5: "rare", 6: "rare", 7: "epic", 8: "epic"}

MATERIALS = {
    "rare_crystal": 500,
    "electronics": 60,
    "polymer": 12,
    "scrap_metal": 8,
}


def load(name):
    with (DATA / name).open(encoding="utf-8") as handle:
        return json.load(handle)


def save(name, payload):
    with (DATA / name).open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")


def faction_of(item):
    for tag in item.get("tags") or []:
        if tag.startswith("faction:"):
            return tag.split(":", 1)[1]
    return None


def build_inputs(price):
    """Deterministic inputs whose base value covers the vendor value of the gun.

    Weapons are bought from the vendor at 16% * 50% = 8% of their price, so the
    recipe has to consume at least that much nominal material value; otherwise
    buy-materials -> craft -> sell is a money printer.
    """
    budget = int(price * 0.08) + 1
    inputs = []
    remaining = budget
    crystals = min(8, remaining // MATERIALS["rare_crystal"])
    if crystals:
        inputs.append({"itemId": "rare_crystal", "qty": crystals})
        remaining -= crystals * MATERIALS["rare_crystal"]
    electronics = min(12, remaining // MATERIALS["electronics"])
    if electronics:
        inputs.append({"itemId": "electronics", "qty": electronics})
        remaining -= electronics * MATERIALS["electronics"]
    polymer = min(20, remaining // MATERIALS["polymer"])
    if polymer:
        inputs.append({"itemId": "polymer", "qty": polymer})
        remaining -= polymer * MATERIALS["polymer"]
    scrap = max(2, -(-remaining // MATERIALS["scrap_metal"]))
    inputs.append({"itemId": "scrap_metal", "qty": min(60, scrap)})
    # Schema allows up to 6 inputs; the builder produces at most 4.
    return inputs


def main():
    items_file = load("items.json")
    recipes_file = load("recipes.json")
    ru = load("i18n/ru.json")
    en = load("i18n/en.json")

    items = {item["id"]: item for item in items_file["items"]}
    recipes = {recipe["id"]: recipe for recipe in recipes_file["recipes"]}
    known = set(recipes)

    offers = []
    added_recipes = 0
    added_items = 0
    added_keys = 0
    worst_slack = None

    for item in items_file["items"]:
        if item["type"] != "weapon":
            continue
        faction = faction_of(item)
        if faction not in FACTIONS:
            continue
        tier = item.get("level", 1)
        if tier < MIN_TIER:
            continue

        weapon_id = item["id"]
        recipe_id = f"craft_{weapon_id}"
        scroll_id = f"recipe_{weapon_id}"
        gate = item["requirements"]["level"]

        if recipe_id not in known:
            inputs = build_inputs(item["price"])
            vendor_sell = int(item["price"] * 0.16) // 2
            input_value = sum(MATERIALS[entry["itemId"]] * entry["qty"] for entry in inputs)
            slack = input_value - vendor_sell
            worst_slack = slack if worst_slack is None else min(worst_slack, slack)
            assert slack >= 0, f"{recipe_id}: vendor loop open by {-slack}"
            recipes_file["recipes"].append(
                {
                    "id": recipe_id,
                    "nameKey": f"recipe.{recipe_id}.name",
                    "descriptionKey": f"recipe.{recipe_id}.desc",
                    "requirements": {"level": gate},
                    "inputs": inputs,
                    "output": {"itemId": weapon_id, "qty": 1},
                    "craftTime": 60,
                }
            )
            known.add(recipe_id)
            added_recipes += 1

        if scroll_id not in items:
            scroll = {
                "id": scroll_id,
                "type": "recipe",
                "recipeId": recipe_id,
                "nameKey": f"item.{scroll_id}.name",
                "descriptionKey": f"item.{scroll_id}.desc",
                "icon": "📜",
                "price": 1,
                "weight": 0.1,
                "rarity": RARITY[tier],
                "requirements": {"level": gate},
                "durability": 1,
                "tags": ["recipe", "one_shot", f"faction:{faction}"],
            }
            items_file["items"].append(scroll)
            items[scroll_id] = scroll
            added_items += 1

        # i18n names are composed from the weapon name so the catalog reads
        # naturally in both languages.
        weapon_ru = ru.get(f"item.{weapon_id}.name", weapon_id)
        weapon_en = en.get(f"item.{weapon_id}.name", weapon_id)
        pairs = {
            f"recipe.{recipe_id}.name": (f"Сборка: {weapon_ru}", f"Assembly: {weapon_en}"),
            f"recipe.{recipe_id}.desc": (
                f"Одноразовый фракционный чертёж. Тратится при сборке: {weapon_ru}.",
                f"One-use faction blueprint. Consumed when building: {weapon_en}.",
            ),
            f"item.{scroll_id}.name": (f"Чертёж: {weapon_ru}", f"Blueprint: {weapon_en}"),
            f"item.{scroll_id}.desc": (
                f"Одноразовый чертёж: {weapon_ru}. Открывает одну сборку.",
                f"One-use blueprint: {weapon_en}. Unlocks a single craft.",
            ),
        }
        for key, (value_ru, value_en) in pairs.items():
            if key not in ru:
                ru[key] = value_ru
                added_keys += 1
            if key not in en:
                en[key] = value_en
                added_keys += 1

        offers.append(
            {
                "factionId": faction,
                "itemId": scroll_id,
                "recipeId": recipe_id,
                "weaponId": weapon_id,
                "tier": tier,
                "tokenPrice": TOKEN_PRICE[tier],
                "reputation": REP_GATE[tier],
            }
        )

    offers.sort(key=lambda offer: (FACTIONS.index(offer["factionId"]), offer["tier"], offer["itemId"]))
    save(
        "faction-blueprints.json",
        {"version": "1.0", "offers": offers},
    )
    save("items.json", items_file)
    save("recipes.json", recipes_file)
    save("i18n/ru.json", ru)
    save("i18n/en.json", en)

    print("offers:", len(offers))
    print("recipes added:", added_recipes, "scrolls added:", added_items, "i18n keys:", added_keys)
    print("worst arbitrage slack:", worst_slack)


if __name__ == "__main__":
    main()
