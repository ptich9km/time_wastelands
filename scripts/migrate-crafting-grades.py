#!/usr/bin/env python3
"""v0.88: graded crafting materials (leather/leather_medium/leather_heavy,
scrap_metal/steel_ingot/heavy_alloy), wood split into resin and coal, coal in
ammo/explosives, resin as a tanning additive, and recipe demand scaling.

Run once after the old crafting data is in place. The script is idempotent: if
the new items already exist it exits without touching data.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"

NEW_ITEMS = [
    {
        "id": "leather_medium",
        "type": "misc",
        "nameKey": "item.leather_medium.name",
        "descriptionKey": "item.leather_medium.desc",
        "icon": "🟫",
        "iconImage": "/assets/icons/loot/leather_medium.png",
        "price": 48,
        "weight": 0.35,
        "requirements": {},
        "rarity": "common",
        "durability": 1,
        "tags": ["resource", "crafting", "leather"],
    },
    {
        "id": "leather_heavy",
        "type": "misc",
        "nameKey": "item.leather_heavy.name",
        "descriptionKey": "item.leather_heavy.desc",
        "icon": "🟫",
        "iconImage": "/assets/icons/loot/leather_heavy.png",
        "price": 240,
        "weight": 0.45,
        "requirements": {},
        "rarity": "common",
        "durability": 1,
        "tags": ["resource", "crafting", "leather"],
    },
    {
        "id": "steel_ingot",
        "type": "misc",
        "nameKey": "item.steel_ingot.name",
        "descriptionKey": "item.steel_ingot.desc",
        "icon": "🔩",
        "iconImage": "/assets/icons/loot/steel_ingot.png",
        "price": 32,
        "weight": 0.5,
        "requirements": {},
        "rarity": "common",
        "durability": 1,
        "tags": ["resource", "crafting", "metal"],
    },
    {
        "id": "heavy_alloy",
        "type": "misc",
        "nameKey": "item.heavy_alloy.name",
        "descriptionKey": "item.heavy_alloy.desc",
        "icon": "🔩",
        "iconImage": "/assets/icons/loot/heavy_alloy.png",
        "price": 160,
        "weight": 0.8,
        "requirements": {},
        "rarity": "common",
        "durability": 1,
        "tags": ["resource", "crafting", "metal"],
    },
    {
        "id": "resin",
        "type": "misc",
        "nameKey": "item.resin.name",
        "descriptionKey": "item.resin.desc",
        "icon": "🟠",
        "iconImage": "/assets/icons/loot/resin.png",
        "price": 12,
        "weight": 0.1,
        "requirements": {},
        "rarity": "common",
        "durability": 1,
        "tags": ["resource", "crafting", "resin"],
    },
    {
        "id": "coal",
        "type": "misc",
        "nameKey": "item.coal.name",
        "descriptionKey": "item.coal.desc",
        "icon": "⚫",
        "iconImage": "/assets/icons/loot/coal.png",
        "price": 12,
        "weight": 0.2,
        "requirements": {},
        "rarity": "common",
        "durability": 1,
        "tags": ["resource", "crafting", "fuel"],
    },
]

NEW_RECIPES = [
    {
        "id": "craft_resin",
        "nameKey": "recipe.craft_resin.name",
        "descriptionKey": "recipe.craft_resin.desc",
        "requirements": {"level": 1},
        "inputs": [{"itemId": "wood", "qty": 2}],
        "output": {"itemId": "resin", "qty": 1},
        "craftTime": 0,
        "starter": False,
    },
    {
        "id": "craft_coal",
        "nameKey": "recipe.craft_coal.name",
        "descriptionKey": "recipe.craft_coal.desc",
        "requirements": {"level": 1},
        "inputs": [{"itemId": "wood", "qty": 2}],
        "output": {"itemId": "coal", "qty": 1},
        "craftTime": 0,
        "starter": False,
    },
    {
        "id": "craft_leather_medium",
        "nameKey": "recipe.craft_leather_medium.name",
        "descriptionKey": "recipe.craft_leather_medium.desc",
        "requirements": {"level": 7},
        "inputs": [
            {"itemId": "leather", "qty": 4},
            {"itemId": "resin", "qty": 1},
        ],
        "output": {"itemId": "leather_medium", "qty": 1},
        "craftTime": 0,
        "starter": False,
    },
    {
        "id": "craft_leather_heavy",
        "nameKey": "recipe.craft_leather_heavy.name",
        "descriptionKey": "recipe.craft_leather_heavy.desc",
        "requirements": {"level": 15},
        "inputs": [
            {"itemId": "leather_medium", "qty": 5},
            {"itemId": "resin", "qty": 1},
        ],
        "output": {"itemId": "leather_heavy", "qty": 1},
        "craftTime": 0,
        "starter": False,
    },
    {
        "id": "craft_steel_ingot",
        "nameKey": "recipe.craft_steel_ingot.name",
        "descriptionKey": "recipe.craft_steel_ingot.desc",
        "requirements": {"level": 7},
        "inputs": [{"itemId": "scrap_metal", "qty": 4}],
        "output": {"itemId": "steel_ingot", "qty": 1},
        "craftTime": 0,
        "starter": False,
    },
    {
        "id": "craft_heavy_alloy",
        "nameKey": "recipe.craft_heavy_alloy.name",
        "descriptionKey": "recipe.craft_heavy_alloy.desc",
        "requirements": {"level": 15},
        "inputs": [{"itemId": "steel_ingot", "qty": 5}],
        "output": {"itemId": "heavy_alloy", "qty": 1},
        "craftTime": 0,
        "starter": False,
    },
    {
        "id": "craft_grenade_f1",
        "nameKey": "recipe.craft_grenade_f1.name",
        "descriptionKey": "recipe.craft_grenade_f1.desc",
        "requirements": {"level": 3},
        "inputs": [
            {"itemId": "scrap_metal", "qty": 3},
            {"itemId": "coal", "qty": 2},
            {"itemId": "sulfur", "qty": 1},
        ],
        "output": {"itemId": "grenade_f1", "qty": 1},
        "craftTime": 0,
        "starter": False,
    },
    {
        "id": "craft_smoke_grenade",
        "nameKey": "recipe.craft_smoke_grenade.name",
        "descriptionKey": "recipe.craft_smoke_grenade.desc",
        "requirements": {"level": 2},
        "inputs": [
            {"itemId": "scrap_metal", "qty": 2},
            {"itemId": "coal", "qty": 1},
            {"itemId": "sulfur", "qty": 1},
            {"itemId": "chemicals", "qty": 1},
        ],
        "output": {"itemId": "smoke_grenade", "qty": 1},
        "craftTime": 0,
        "starter": False,
    },
    {
        "id": "craft_flashbang",
        "nameKey": "recipe.craft_flashbang.name",
        "descriptionKey": "recipe.craft_flashbang.desc",
        "requirements": {"level": 2},
        "inputs": [
            {"itemId": "scrap_metal", "qty": 2},
            {"itemId": "coal", "qty": 1},
            {"itemId": "chemicals", "qty": 1},
        ],
        "output": {"itemId": "flashbang", "qty": 1},
        "craftTime": 0,
        "starter": False,
    },
    {
        "id": "craft_molotov",
        "nameKey": "recipe.craft_molotov.name",
        "descriptionKey": "recipe.craft_molotov.desc",
        "requirements": {"level": 2},
        "inputs": [
            {"itemId": "wood", "qty": 2},
            {"itemId": "coal", "qty": 1},
            {"itemId": "chemicals", "qty": 1},
        ],
        "output": {"itemId": "molotov", "qty": 1},
        "craftTime": 0,
        "starter": False,
    },
]

TRAINING_OFFERS = [
    ("craft_resin", 0),
    ("craft_coal", 0),
    ("craft_leather_medium", 80),
    ("craft_leather_heavy", 200),
    ("craft_steel_ingot", 70),
    ("craft_heavy_alloy", 180),
    ("craft_grenade_f1", 60),
    ("craft_smoke_grenade", 45),
    ("craft_flashbang", 40),
    ("craft_molotov", 50),
]

AMMO_RECIPES = [
    "craft_ammo_light",
    "craft_ammo_medium",
    "craft_ammo_heavy",
    "craft_ammo_ap",
    "craft_ammo_flare",
    "craft_ammo_rocket",
    "craft_ammo_energy",
]

LEATHER_GRADES = ["leather", "leather_medium", "leather_heavy"]
METAL_GRADES = ["scrap_metal", "steel_ingot", "heavy_alloy"]


def band_for(level: int) -> int:
    if level <= 6:
        return 0
    if level <= 14:
        return 1
    return 2


def merge_inputs(inputs: list[dict]) -> list[dict]:
    merged: list[dict] = []
    seen: dict[str, dict] = {}
    for entry in inputs:
        if entry["itemId"] in seen:
            seen[entry["itemId"]]["qty"] += entry["qty"]
        else:
            copy = {"itemId": entry["itemId"], "qty": entry["qty"]}
            seen[entry["itemId"]] = copy
            merged.append(copy)
    return merged


def main() -> None:
    items_payload = json.loads((DATA / "items.json").read_text(encoding="utf-8"))
    recipes_payload = json.loads((DATA / "recipes.json").read_text(encoding="utf-8"))
    training_payload = json.loads((DATA / "training.json").read_text(encoding="utf-8"))
    quests_payload = json.loads((DATA / "quests.json").read_text(encoding="utf-8"))

    items = items_payload["items"]
    recipes = recipes_payload["recipes"]
    if any(item["id"] == "steel_ingot" for item in items):
        print("already migrated")
        return

    items.extend(NEW_ITEMS)
    items_by_id = {item["id"]: item for item in items}

    recipe_by_id = {recipe["id"]: recipe for recipe in recipes}
    # Leather tanning uses resin.
    recipe_by_id["craft_leather"]["inputs"] = [
        {"itemId": "rat_pelt", "qty": 1},
        {"itemId": "resin", "qty": 1},
    ]

    # Coal is required by every ammunition recipe.
    for recipe_id in AMMO_RECIPES:
        recipe = recipe_by_id[recipe_id]
        if not any(entry["itemId"] == "coal" for entry in recipe["inputs"]):
            recipe["inputs"].append({"itemId": "coal", "qty": 1})

    # Migrate armor / weapon / backpack recipes to graded base materials and a
    # WoW-like demand curve.
    for recipe in recipes:
        output = items_by_id.get(recipe["output"]["itemId"])
        if output is None or output["type"] not in ("armor", "weapon", "backpack"):
            continue
        level = recipe.get("requirements", {}).get("level", 1)
        b = band_for(level)
        leather_id = LEATHER_GRADES[b]
        metal_id = METAL_GRADES[b]
        inputs = recipe["inputs"]

        # Map existing basic leather and scrap piles to the band's grade.
        for entry in inputs:
            if entry["itemId"] == "leather":
                entry["itemId"] = leather_id
            elif entry["itemId"] == "scrap_metal":
                entry["itemId"] = metal_id

        # Scale metal counts upward with level (2-4 early -> 8-12 late).
        metal_target = max(2, min(14, round(1.5 + level * 0.4)))
        metal_entry = next((e for e in inputs if e["itemId"] == metal_id), None)
        if metal_entry is not None:
            metal_entry["qty"] = max(metal_entry["qty"], metal_target)

        if output["type"] == "armor":
            # Every armor recipe keeps thread and gains the band's leather.
            thread = next((e for e in inputs if e["itemId"] == "thread"), None)
            if thread is not None:
                thread["qty"] = max(
                    thread["qty"], min(10, round(1 + level * 0.3))
                )
            slot_bonus = 1 if output.get("slot") in ("torso", "jacket") else 0
            leather_target = max(
                2, min(16, round(1.5 + level * 0.55) + slot_bonus)
            )
            rope = next((e for e in inputs if e["itemId"] == "rope"), None)
            leather_entry = next((e for e in inputs if e["itemId"] == leather_id), None)
            if rope is not None and leather_entry is None:
                rope["itemId"] = leather_id
                rope["qty"] = max(rope["qty"], leather_target)
            elif leather_entry is not None:
                leather_entry["qty"] = max(leather_entry["qty"], leather_target)
            else:
                if len(inputs) < 6:
                    inputs.append({"itemId": leather_id, "qty": leather_target})
                else:
                    # Keep the six-input schema limit: replace the last
                    # auxiliary ingredient with leather.
                    inputs[-1] = {"itemId": leather_id, "qty": leather_target}
        elif output["type"] == "weapon":
            leather_qty = [1, 2, 3][b]
            leather_entry = next((e for e in inputs if e["itemId"] == leather_id), None)
            if leather_entry is not None:
                leather_entry["qty"] = max(leather_entry["qty"], leather_qty)
            elif len(inputs) < 6:
                inputs.append({"itemId": leather_id, "qty": leather_qty})
        else:  # backpack
            thread = next((e for e in inputs if e["itemId"] == "thread"), None)
            if thread is not None:
                thread["qty"] = max(
                    thread["qty"], min(20, round(2 + level * 0.8))
                )
            leather_entry = next((e for e in inputs if e["itemId"] == leather_id), None)
            leather_target = max(2, min(16, round(1 + level * 0.6)))
            if leather_entry is not None:
                leather_entry["qty"] = max(leather_entry["qty"], leather_target)

        recipe["inputs"] = merge_inputs(inputs)
        if len(recipe["inputs"]) > 6:
            raise SystemExit(f"too many inputs after migration: {recipe['id']}")

    recipes.extend(NEW_RECIPES)

    # Training catalog: every new recipe must have a learning source.
    existing_offers = {offer["recipeId"] for offer in training_payload["offers"]}
    for recipe_id, price in TRAINING_OFFERS:
        if recipe_id not in existing_offers:
            training_payload["offers"].append({"recipeId": recipe_id, "price": price})

    # Beginner quest teaches the new wood-splitting recipes too.
    for quest in quests_payload["quests"]:
        if quest["id"] == "workshop_basics":
            for recipe_id in ("craft_resin", "craft_coal"):
                if recipe_id not in quest["startRecipes"]:
                    quest["startRecipes"].append(recipe_id)

    # i18n keys.
    ru_extra = {
        "item.leather.name": "Простая кожа",
        "item.leather.desc": "Выделанная шкура. Основа для простой одежды, ремней и обмоток.",
        "item.leather_medium.name": "Средняя кожа",
        "item.leather_medium.desc": "Плотная кожа средней ступени. Идёт на крепкую броню и снаряжение.",
        "item.leather_heavy.name": "Тяжёлая кожа",
        "item.leather_heavy.desc": "Толстая многослойная кожа для тяжёлой брони и ранцев.",
        "item.steel_ingot.name": "Стальной слиток",
        "item.steel_ingot.desc": "Переплавленный лом. Прочнее и дороже обычного металла.",
        "item.heavy_alloy.name": "Тяжёлый сплав",
        "item.heavy_alloy.desc": "Плотный сплав для высокоуровневого оружия и брони.",
        "item.resin.name": "Смола",
        "item.resin.desc": "Древесная смола. Добавка для дубления кожи.",
        "item.coal.name": "Уголь",
        "item.coal.desc": "Древесный уголь. Топливо для пороха, патронов и взрывчатки.",
        "item.wood.desc": "Сухие обломки досок и веток. Из них получают смолу и уголь.",
        "recipe.craft_resin.name": "Выделить смолу",
        "recipe.craft_resin.desc": "Перегоняет два куска дерева в древесную смолу.",
        "recipe.craft_coal.name": "Выжечь уголь",
        "recipe.craft_coal.desc": "Пережигает два куска дерева в древесный уголь.",
        "recipe.craft_leather.name": "Выделать кожу",
        "recipe.craft_leather.desc": "Обрабатывает крысиную шкуру со смолой в простую кожу.",
        "recipe.craft_leather_medium.name": "Выделать среднюю кожу",
        "recipe.craft_leather_medium.desc": "Четыре простых кожи и смола дают одну среднюю кожу.",
        "recipe.craft_leather_heavy.name": "Выделать тяжёлую кожу",
        "recipe.craft_leather_heavy.desc": "Пять средних кож и смола дают одну тяжёлую кожу.",
        "recipe.craft_steel_ingot.name": "Переплавить сталь",
        "recipe.craft_steel_ingot.desc": "Четыре куска металла превращаются в стальной слиток.",
        "recipe.craft_heavy_alloy.name": "Сплавить тяжёлый сплав",
        "recipe.craft_heavy_alloy.desc": "Пять стальных слитков дают один тяжёлый сплав.",
        "recipe.craft_grenade_f1.name": "Собрать гранату Ф-1",
        "recipe.craft_grenade_f1.desc": "Металл, уголь и сера для осколочной гранаты.",
        "recipe.craft_smoke_grenade.name": "Собрать дымовую гранату",
        "recipe.craft_smoke_grenade.desc": "Металл, уголь, сера и химия для дымовой завесы.",
        "recipe.craft_flashbang.name": "Собрать светошумовую гранату",
        "recipe.craft_flashbang.desc": "Металл, уголь и химия для ослепляющего заряда.",
        "recipe.craft_molotov.name": "Собрать коктейль Молотова",
        "recipe.craft_molotov.desc": "Дерево, уголь и химия для зажигательной бутылки.",
    }
    en_extra = {
        "item.leather.name": "Simple Leather",
        "item.leather.desc": "Tanned hide. The base for simple clothing, straps and wraps.",
        "item.leather_medium.name": "Medium Leather",
        "item.leather_medium.desc": "Dense medium-grade leather for sturdy armor and gear.",
        "item.leather_heavy.name": "Heavy Leather",
        "item.leather_heavy.desc": "Thick layered leather for heavy armor and backpacks.",
        "item.steel_ingot.name": "Steel Ingot",
        "item.steel_ingot.desc": "Smelted scrap. Stronger and more valuable than plain metal.",
        "item.heavy_alloy.name": "Heavy Alloy",
        "item.heavy_alloy.desc": "Dense alloy for high-level weapons and armor.",
        "item.resin.name": "Resin",
        "item.resin.desc": "Wood resin. A tanning additive for leather.",
        "item.coal.name": "Coal",
        "item.coal.desc": "Charcoal. Fuel for gunpowder, ammunition and explosives.",
        "item.wood.desc": "Dry planks and branches. Can be split into resin and coal.",
        "recipe.craft_resin.name": "Extract Resin",
        "recipe.craft_resin.desc": "Distills two pieces of wood into wood resin.",
        "recipe.craft_coal.name": "Burn Charcoal",
        "recipe.craft_coal.desc": "Burns two pieces of wood into charcoal.",
        "recipe.craft_leather.name": "Tan Leather",
        "recipe.craft_leather.desc": "Processes a rat pelt with resin into simple leather.",
        "recipe.craft_leather_medium.name": "Tan Medium Leather",
        "recipe.craft_leather_medium.desc": "Four simple leathers and resin make one medium leather.",
        "recipe.craft_leather_heavy.name": "Tan Heavy Leather",
        "recipe.craft_leather_heavy.desc": "Five medium leathers and resin make one heavy leather.",
        "recipe.craft_steel_ingot.name": "Smelt Steel Ingot",
        "recipe.craft_steel_ingot.desc": "Four pieces of scrap metal become one steel ingot.",
        "recipe.craft_heavy_alloy.name": "Smelt Heavy Alloy",
        "recipe.craft_heavy_alloy.desc": "Five steel ingots become one heavy alloy.",
        "recipe.craft_grenade_f1.name": "Craft F-1 Grenade",
        "recipe.craft_grenade_f1.desc": "Metal, coal and sulfur for a fragmentation grenade.",
        "recipe.craft_smoke_grenade.name": "Craft Smoke Grenade",
        "recipe.craft_smoke_grenade.desc": "Metal, coal, sulfur and chemicals for a smoke screen.",
        "recipe.craft_flashbang.name": "Craft Flashbang",
        "recipe.craft_flashbang.desc": "Metal, coal and chemicals for a blinding charge.",
        "recipe.craft_molotov.name": "Craft Molotov",
        "recipe.craft_molotov.desc": "Wood, coal and chemicals for an incendiary bottle.",
    }
    for lang, extra in (("ru", ru_extra), ("en", en_extra)):
        path = DATA / "i18n" / f"{lang}.json"
        dictionary = json.loads(path.read_text(encoding="utf-8"))
        dictionary.update(extra)
        path.write_text(
            json.dumps(dictionary, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

    for filename, payload in (
        ("items.json", items_payload),
        ("recipes.json", recipes_payload),
        ("training.json", training_payload),
        ("quests.json", quests_payload),
    ):
        (DATA / filename).write_text(
            json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
    print(
        f"items={len(items)} recipes={len(recipes)} "
        f"training={len(training_payload['offers'])}"
    )


if __name__ == "__main__":
    main()
