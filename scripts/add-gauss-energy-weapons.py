#!/usr/bin/env python3
"""Art 32: the Gauss, rocket and energy weapon families.

`art_extraction/32-high-level-weapons.md` ordered two atlases and a table of
items. This script materialises that table: it adds the weapons, their recipes
and one-use scrolls for the event-only tiers, puts the shop tiers into the right
city, and writes the RU/EN name/description keys.

Rules the data has to respect (pinned by tests/v028-level-stretch.test.ts):

    tier      energy  sniper  heavy
    2           8       -      -
    3          11       9      -
    4          13      11      12
    5          15      14      14
    6          17       -       16
    7           -       -       19
    8          22      22       22

Tiers 1-6 are base shop stock, tiers 7-8 are the offer/caravan layer, so the
tier 7-8 guns ship as one-use recipes whose scrolls drop from bosses and golden
NPCs (rollRecipeDrops). Every weapon/scroll/recipe id is added once; re-running
the script is a no-op.

Run:  python3 scripts/add-gauss-energy-weapons.py
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"

WEAPONS = [
    # --- energy (ammo: energy) -------------------------------------------------
    {
        "id": "energy_pistol",
        "name": "Энергопистолет",
        "name_en": "Energy pistol",
        "desc": "Первый шаг в энергетику: дешёвый пистолет с одной ёмкостью в рукояти.",
        "desc_en": "The entry point of the energy line: a cheap pistol with a single cell in the grip.",
        "level": 2,
        "gate": 8,
        "category": "energy",
        "damage": (9, 15),
        "range": 3,
        "pen": 16,
        "charges": 6,
        "burst": 1,
        "ap": 8,
        "reload_ap": 4,
        "price": 1400,
        "weight": 1.6,
        "durability": 100,
        "rarity": "uncommon",
        "req": {"str": 3},
        "icon": "🔫",
    },
    {
        "id": "plasma_carbine",
        "name": "Плазменный карабин",
        "name_en": "Plasma carbine",
        "desc": "Компактный плазмер: заметная фиолетовая камера и очередь по два выстрела.",
        "desc_en": "A compact plasma gun with a visible violet chamber and a two-shot burst.",
        "level": 3,
        "gate": 11,
        "category": "energy",
        "damage": (15, 23),
        "range": 4,
        "pen": 26,
        "charges": 8,
        "burst": 2,
        "ap": 9,
        "reload_ap": 4,
        "price": 2600,
        "weight": 4.5,
        "durability": 120,
        "rarity": "rare",
        "req": {"str": 6},
        "icon": "🔫",
    },
    {
        "id": "energy_rifle",
        "name": "Энергетическая винтовка",
        "name_en": "Energy rifle",
        "desc": "Универсальная энерговинтовка с циановой катушкой вдоль ствола.",
        "desc_en": "A general-purpose energy rifle with a cyan coil along the barrel.",
        "level": 4,
        "gate": 13,
        "category": "energy",
        "damage": (20, 30),
        "range": 5,
        "pen": 32,
        "charges": 10,
        "burst": 2,
        "ap": 10,
        "reload_ap": 5,
        "price": 4200,
        "weight": 5.5,
        "durability": 150,
        "rarity": "rare",
        "req": {"str": 7},
        "icon": "🔫",
    },
    {
        "id": "plasma_repeater",
        "name": "Плазменный повторитель",
        "name_en": "Plasma repeater",
        "desc": "Тяжёлый корпус, два магазина-ёмкости и очередь по три сгустка.",
        "desc_en": "A bulky twin-cell body that fires a three-bolt burst.",
        "level": 5,
        "gate": 15,
        "category": "energy",
        "damage": (17, 27),
        "range": 4,
        "pen": 30,
        "charges": 12,
        "burst": 3,
        "ap": 9,
        "reload_ap": 5,
        "price": 6000,
        "weight": 6.5,
        "durability": 170,
        "rarity": "epic",
        "req": {"str": 8},
        "icon": "🔫",
    },
    {
        "id": "energy_marksman",
        "name": "Энергетическая снайперка",
        "name_en": "Energy marksman rifle",
        "desc": "Длинный излучатель с оптикой: один точный выстрел на дальнюю дистанцию.",
        "desc_en": "A long emitter with optics: one accurate shot at long range.",
        "level": 6,
        "gate": 17,
        "category": "energy",
        "damage": (26, 38),
        "range": 7,
        "pen": 42,
        "charges": 8,
        "burst": 1,
        "ap": 11,
        "reload_ap": 5,
        "price": 11000,
        "weight": 5.0,
        "durability": 190,
        "rarity": "epic",
        "req": {"str": 8, "per": 7},
        "icon": "🔭",
    },
    {
        "id": "plasma_cannon",
        "name": "Плазменная пушка",
        "name_en": "Plasma cannon",
        "desc": "Две связки ёмкостей и широкий раструб: очередь плазмы по площади.",
        "desc_en": "Two stacked cells and a wide muzzle: a plasma burst that hits hard.",
        "level": 8,
        "gate": 22,
        "category": "energy",
        "damage": (46, 70),
        "range": 5,
        "pen": 60,
        "charges": 6,
        "burst": 2,
        "ap": 13,
        "reload_ap": 6,
        "price": 38000,
        "weight": 11.0,
        "durability": 230,
        "rarity": "epic",
        "req": {"str": 12},
        "icon": "🔫",
    },
    {
        "id": "fusion_lance",
        "name": "Термоядерное копьё",
        "name_en": "Fusion lance",
        "desc": "Верх ветки: копейный излучатель с тремя кольцами и пробивным залпом.",
        "desc_en": "The top of the branch: a lance emitter with three rings and a piercing salvo.",
        "level": 8,
        "gate": 22,
        "category": "energy",
        "damage": (55, 85),
        "range": 6,
        "pen": 70,
        "charges": 4,
        "burst": 1,
        "ap": 12,
        "reload_ap": 6,
        "price": 44000,
        "weight": 8.0,
        "durability": 210,
        "rarity": "epic",
        "req": {"str": 11, "per": 9},
        "icon": "🔭",
    },
    # --- gauss (ammo: heavy, sniper model) ------------------------------------
    {
        "id": "gauss_scout",
        "name": "Гаусс-карабин «Разведчик»",
        "name_en": "Gauss scout carbine",
        "desc": "Короткая рельсовая винтовка на две катушки: первый гаусс в игре.",
        "desc_en": "A short two-coil rail rifle: the first gauss weapon in the game.",
        "level": 3,
        "gate": 9,
        "category": "sniper",
        "damage": (22, 32),
        "range": 8,
        "pen": 36,
        "charges": 5,
        "burst": 1,
        "ap": 12,
        "reload_ap": 6,
        "price": 3000,
        "weight": 7.0,
        "durability": 110,
        "rarity": "rare",
        "req": {"str": 6},
        "icon": "🔭",
    },
    {
        "id": "gauss_rifle",
        "name": "Гаусс-винтовка",
        "name_en": "Gauss rifle",
        "desc": "Прямой рельс и массивная ствольная коробка: базовая гаусс-винтовка.",
        "desc_en": "A straight rail and a blocky receiver: the standard gauss rifle.",
        "level": 4,
        "gate": 11,
        "category": "sniper",
        "damage": (30, 42),
        "range": 9,
        "pen": 46,
        "charges": 5,
        "burst": 1,
        "ap": 14,
        "reload_ap": 6,
        "price": 5200,
        "weight": 8.5,
        "durability": 120,
        "rarity": "rare",
        "req": {"str": 7},
        "icon": "🔭",
    },
    {
        "id": "gauss_marksman",
        "name": "Гаусс-снайперка",
        "name_en": "Gauss marksman rifle",
        "desc": "Длинный рельс и оптика: точная гаусс-винтовка для дальнего боя.",
        "desc_en": "A long rail with optics: the accurate long-range gauss.",
        "level": 5,
        "gate": 14,
        "category": "sniper",
        "damage": (38, 54),
        "range": 10,
        "pen": 56,
        "charges": 5,
        "burst": 1,
        "ap": 15,
        "reload_ap": 7,
        "price": 8600,
        "weight": 9.0,
        "durability": 130,
        "rarity": "epic",
        "req": {"str": 8, "per": 7},
        "icon": "🔭",
    },
    {
        "id": "gauss_annihilator",
        "name": "Гаусс-аннигилятор",
        "name_en": "Gauss annihilator",
        "desc": "Четыре катушки и усиленный дульный тормоз: топовая рельсовая снайперка.",
        "desc_en": "Four coils and a reinforced muzzle brake: the top rail sniper.",
        "level": 8,
        "gate": 22,
        "category": "sniper",
        "damage": (55, 80),
        "range": 12,
        "pen": 75,
        "charges": 3,
        "burst": 1,
        "ap": 18,
        "reload_ap": 8,
        "price": 42000,
        "weight": 13.0,
        "durability": 140,
        "rarity": "epic",
        "req": {"str": 11, "per": 10},
        "icon": "🔭",
    },
    # --- rocket launchers (ammo: heavy) --------------------------------------
    {
        "id": "rpg_light",
        "name": "Реактивная труба",
        "name_en": "Light rocket tube",
        "desc": "Одноразовая труба с одной ракетой: дешёвый тяжёлый аргумент.",
        "desc_en": "A single-shot tube: the cheap heavy argument.",
        "level": 4,
        "gate": 12,
        "category": "heavy",
        "damage": (40, 60),
        "range": 5,
        "pen": 60,
        "charges": 1,
        "burst": 1,
        "ap": 14,
        "reload_ap": 8,
        "price": 3400,
        "weight": 6.0,
        "durability": 90,
        "rarity": "rare",
        "req": {"str": 8},
        "icon": "🚀",
    },
    {
        "id": "rpg_standard",
        "name": "Реактивный гранатомёт",
        "name_en": "Rocket launcher",
        "desc": "Перезаряжаемый гранатомёт с магазином на две ракеты.",
        "desc_en": "A reloadable launcher with a two-rocket magazine.",
        "level": 5,
        "gate": 14,
        "category": "heavy",
        "damage": (52, 78),
        "range": 6,
        "pen": 70,
        "charges": 2,
        "burst": 1,
        "ap": 15,
        "reload_ap": 9,
        "price": 6800,
        "weight": 9.0,
        "durability": 100,
        "rarity": "epic",
        "req": {"str": 9},
        "icon": "🚀",
    },
    {
        "id": "rpg_heavy",
        "name": "Тяжёлый гранатомёт",
        "name_en": "Heavy rocket launcher",
        "desc": "Широкая труба и два подвесных заряда: тяжёлый залп по площади.",
        "desc_en": "A wide tube with two slung rockets: a heavy area salvo.",
        "level": 6,
        "gate": 16,
        "category": "heavy",
        "damage": (66, 96),
        "range": 6,
        "pen": 78,
        "charges": 3,
        "burst": 1,
        "ap": 16,
        "reload_ap": 9,
        "price": 12000,
        "weight": 12.0,
        "durability": 110,
        "rarity": "epic",
        "req": {"str": 10},
        "icon": "🚀",
    },
    {
        "id": "rocket_lance",
        "name": "Ракетное копьё",
        "name_en": "Rocket lance",
        "desc": "Бронебойная ракета с заострённым наконечником: пробивает тяжёлую броню.",
        "desc_en": "An armour-piercing rocket with a pointed head: punches through heavy plates.",
        "level": 7,
        "gate": 19,
        "category": "heavy",
        "damage": (84, 120),
        "range": 7,
        "pen": 88,
        "charges": 2,
        "burst": 1,
        "ap": 17,
        "reload_ap": 10,
        "price": 26000,
        "weight": 13.0,
        "durability": 120,
        "rarity": "epic",
        "req": {"str": 12},
        "icon": "🚀",
    },
    {
        "id": "siege_launcher",
        "name": "Осадный гранатомёт",
        "name_en": "Siege launcher",
        "desc": "Квадратный раструб и сошки: осадный залп на четыре заряда.",
        "desc_en": "A square muzzle and a bipod: a four-round siege salvo.",
        "level": 8,
        "gate": 22,
        "category": "heavy",
        "damage": (104, 150),
        "range": 6,
        "pen": 95,
        "charges": 4,
        "burst": 1,
        "ap": 18,
        "reload_ap": 10,
        "price": 46000,
        "weight": 16.0,
        "durability": 130,
        "rarity": "epic",
        "req": {"str": 13},
        "icon": "🚀",
    },
]

# Tier 7-8 guns are event-only stock, so they come as one-use recipe scrolls.
SCROLL_TIERS = {
    "gauss_annihilator": 8,
    "rocket_lance": 7,
    "siege_launcher": 8,
    "plasma_cannon": 8,
    "fusion_lance": 8,
}

# Tier 1-6 guns are base shop stock. `rusty_key` (band 5-21) reaches tier 6, so it
# carries everything except the first two tiers; lower tiers also land in the
# smaller towns, matching their level bands.
SHOP_STOCK = {
    "zarya_shop": ["energy_pistol"],
    "pepel_shop": ["energy_pistol"],
    "caravan_shop": ["energy_pistol"],
    "soviet_base_shop": ["plasma_carbine", "gauss_scout"],
    "rusty_key_shop": [
        "energy_pistol",
        "plasma_carbine",
        "gauss_scout",
        "energy_rifle",
        "gauss_rifle",
        "rpg_light",
        "plasma_repeater",
        "gauss_marksman",
        "rpg_standard",
        "energy_marksman",
        "rpg_heavy",
    ],
}

# Material costs are sized so the recipe cannot become a money printer: the
# arbitrage guard (tests/v06-craft-arbitrage.test.ts) demands
# vendorSellValue(output) <= sum(input.price * qty), and a weapon sells for 8% of
# its price. Tier-7/8 guns are expensive, so the rare-crystal count carries most
# of the value.
RECIPE_INPUTS = {
    "rocket_lance": [
        {"itemId": "scrap_metal", "qty": 6},
        {"itemId": "electronics", "qty": 4},
        {"itemId": "rare_crystal", "qty": 4},
        {"itemId": "energy_cell", "qty": 2},
    ],
    "gauss_annihilator": [
        {"itemId": "scrap_metal", "qty": 8},
        {"itemId": "electronics", "qty": 6},
        {"itemId": "rare_crystal", "qty": 6},
        {"itemId": "energy_cell", "qty": 3},
        {"itemId": "polymer", "qty": 2},
    ],
    "plasma_cannon": [
        {"itemId": "scrap_metal", "qty": 8},
        {"itemId": "electronics", "qty": 6},
        {"itemId": "rare_crystal", "qty": 5},
        {"itemId": "energy_cell", "qty": 4},
    ],
    "fusion_lance": [
        {"itemId": "scrap_metal", "qty": 8},
        {"itemId": "electronics", "qty": 7},
        {"itemId": "rare_crystal", "qty": 6},
        {"itemId": "energy_cell", "qty": 4},
        {"itemId": "polymer", "qty": 2},
    ],
    "siege_launcher": [
        {"itemId": "scrap_metal", "qty": 10},
        {"itemId": "electronics", "qty": 8},
        {"itemId": "rare_crystal", "qty": 6},
        {"itemId": "energy_cell", "qty": 4},
        {"itemId": "polymer", "qty": 3},
    ],
}


def load(name: str):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def save(name: str, payload) -> None:
    (DATA / name).write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def weapon_entry(spec: dict) -> dict:
    entry = {
        "id": spec["id"],
        "type": "weapon",
        "slot": "weapon",
        "weaponCategory": spec["category"],
        "handsRequired": 1 if spec["category"] == "energy" and spec["level"] <= 3 else 2,
        "nameKey": f"item.{spec['id']}.name",
        "descriptionKey": f"item.{spec['id']}.desc",
        "icon": spec["icon"],
        "iconImage": f"/assets/icons/equipment/{spec['id']}.png",
        "price": spec["price"],
        "weight": spec["weight"],
        "level": spec["level"],
        "damage": {"min": spec["damage"][0], "max": spec["damage"][1]},
        "range": spec["range"],
        "spread": 45 if spec["category"] == "heavy" else 55 if spec["category"] == "energy" else 70,
        "sniper": spec["category"] == "sniper",
        "apCost": spec["ap"],
        "reloadAp": spec["reload_ap"],
        "pen": spec["pen"],
        "charges": spec["charges"],
        "ammoType": "energy" if spec["category"] == "energy" else "heavy",
        "burst": spec["burst"],
        "requirements": {"level": spec["gate"], **spec["req"]},
        "rarity": spec["rarity"],
        "durability": spec["durability"],
        "tags": sorted({
            "firearm",
            "energy" if spec["category"] == "energy" else "rocket"
            if spec["category"] == "heavy"
            else "gauss",
            "neon" if spec["category"] == "energy" else "heavy",
        }),
        "factionRep": 0,
    }
    return entry


def main() -> int:
    items_doc = load("items.json")
    recipes_doc = load("recipes.json")
    shops_doc = load("shops.json")
    ru = load("i18n/ru.json")
    en = load("i18n/en.json")

    items = items_doc["items"]
    recipes = recipes_doc["recipes"]
    by_id = {item["id"]: item for item in items}
    recipe_ids = {recipe["id"] for recipe in recipes}

    added = []
    for spec in WEAPONS:
        if spec["id"] not in by_id:
            items.append(weapon_entry(spec))
            added.append(spec["id"])
        ru[f"item.{spec['id']}.name"] = spec["name"]
        en[f"item.{spec['id']}.name"] = spec["name_en"]
        ru[f"item.{spec['id']}.desc"] = spec["desc"]
        en[f"item.{spec['id']}.desc"] = spec["desc_en"]

    for weapon_id, tier in SCROLL_TIERS.items():
        spec = next(entry for entry in WEAPONS if entry["id"] == weapon_id)
        recipe_id = f"craft_{weapon_id}"
        scroll_id = f"recipe_{weapon_id}"
        existing_recipe = next(
            (recipe for recipe in recipes if recipe["id"] == recipe_id), None
        )
        payload = {
            "id": recipe_id,
            "nameKey": f"recipe.{recipe_id}.name",
            "descriptionKey": f"recipe.{recipe_id}.desc",
            "requirements": {"level": spec["gate"]},
            "inputs": RECIPE_INPUTS[weapon_id],
            "output": {"itemId": weapon_id, "qty": 1},
            "craftTime": 240,
        }
        if existing_recipe is None:
            recipes.append(payload)
        else:
            # Re-running the script keeps the tuned inputs in sync with the table.
            existing_recipe.update(payload)
        if scroll_id not in by_id:
            items.append(
                {
                    "id": scroll_id,
                    "type": "recipe",
                    "recipeId": recipe_id,
                    "nameKey": f"item.{scroll_id}.name",
                    "descriptionKey": f"item.{scroll_id}.desc",
                    "icon": "📜",
                    "price": 1,
                    "weight": 0.1,
                    "rarity": "epic",
                    "requirements": {"level": spec["gate"]},
                    "durability": 1,
                    "tags": ["recipe", "one_shot"],
                }
            )
        ru[f"item.{scroll_id}.name"] = f"Чертёж: {spec['name']}"
        en[f"item.{scroll_id}.name"] = f"Blueprint: {spec['name_en']}"
        ru[f"item.{scroll_id}.desc"] = "Одноразовый чертёж. Открывает рецепт навсегда."
        en[f"item.{scroll_id}.desc"] = "A one-use blueprint. Unlocks the recipe forever."
        ru[f"recipe.{recipe_id}.name"] = f"Собрать: {spec['name']}"
        en[f"recipe.{recipe_id}.name"] = f"Craft: {spec['name_en']}"
        ru[f"recipe.{recipe_id}.desc"] = spec["desc"]
        en[f"recipe.{recipe_id}.desc"] = spec["desc_en"]

    for shop_id, weapon_ids in SHOP_STOCK.items():
        shop = next(entry for entry in shops_doc["shops"] if entry["id"] == shop_id)
        stocked = {entry["itemId"] for entry in shop["stock"]}
        for weapon_id in weapon_ids:
            if weapon_id in stocked:
                continue
            tier = next(spec["level"] for spec in WEAPONS if spec["id"] == weapon_id)
            shop["stock"].append({"itemId": weapon_id, "baseQty": 1 if tier >= 5 else 2})

    save("items.json", items_doc)
    save("recipes.json", recipes_doc)
    save("shops.json", shops_doc)
    save("i18n/ru.json", ru)
    save("i18n/en.json", en)

    print(f"weapons added: {len(added)} ({', '.join(added) if added else 'none'})")
    print(f"scrolls/recipes: {len(SCROLL_TIERS)}")
    print(f"i18n keys: ru {len(ru)}, en {len(en)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
