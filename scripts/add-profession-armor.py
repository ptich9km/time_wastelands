#!/usr/bin/env python3
"""Add the 42 profession armor sets, their recipes and one-shot set blueprints.

Idempotent: generated items start with profession prefixes (psi_l, eng_l,
stalker_l, merc_l, medic_l, trader_l, scav_l), recipes with craft_...,
blueprints with blueprint_...; all of them are removed before the pass. Art
icons are produced separately (docs: art_extraction/40 and 62).

Run after changing the design table or the profession bonuses:
    py -3 scripts/add-profession-armor.py
"""

from __future__ import annotations

import json
from copy import deepcopy
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"

SLOTS = ["head", "torso", "jacket", "legs", "boots"]
SLOT_RU = {
    "head": "Шлем",
    "torso": "Жилет",
    "jacket": "Куртка",
    "legs": "Штаны",
    "boots": "Ботинки",
}
SLOT_EN = {
    "head": "Helmet",
    "torso": "Vest",
    "jacket": "Jacket",
    "legs": "Trousers",
    "boots": "Boots",
}

# id, gate, tier, weight, profession, RU name, EN name, head RU, head EN, jacket RU, jacket EN
SETS = [
    ("psi_l6_acolyte", 6, 3, "light", "psionik", "Послушник", "Acolyte", "Капюшон", "Hood", "Плащ", "Cloak"),
    ("psi_l9_medium", 9, 4, "light", "psionik", "Медиум", "Medium", "Капюшон", "Hood", "Плащ", "Cloak"),
    ("psi_l12_oracle", 12, 5, "medium", "psionik", "Оракул", "Oracle", "Шлем", "Helmet", "Плащ", "Cloak"),
    ("psi_l15_seer", 15, 6, "medium", "psionik", "Провидец", "Seer", "Шлем", "Helmet", "Плащ", "Cloak"),
    ("psi_l18_visionary", 18, 7, "light", "psionik", "Ясновидец", "Visionary", "Капюшон", "Hood", "Плащ", "Cloak"),
    ("psi_l21_avatar", 21, 8, "medium", "psionik", "Аватар", "Avatar", "Маска", "Mask", "Плащ", "Cloak"),
    ("eng_l6_mechanic", 6, 3, "medium", "engineer", "Механик", "Mechanic", "Шлем", "Helmet", "Куртка", "Jacket"),
    ("eng_l9_repairman", 9, 4, "heavy", "engineer", "Ремонтник", "Repairman", "Шлем", "Helmet", "Куртка", "Jacket"),
    ("eng_l12_technician", 12, 5, "medium", "engineer", "Техник", "Technician", "Шлем", "Helmet", "Куртка", "Jacket"),
    ("eng_l15_constructor", 15, 6, "heavy", "engineer", "Конструктор", "Constructor", "Шлем", "Helmet", "Куртка", "Jacket"),
    ("eng_l18_master", 18, 7, "medium", "engineer", "Мастер", "Master", "Шлем", "Helmet", "Куртка", "Jacket"),
    ("eng_l21_architect", 21, 8, "heavy", "engineer", "Архитектор", "Architect", "Шлем", "Helmet", "Куртка", "Jacket"),
    ("stalker_l6_scout", 6, 3, "light", "stalker", "Разведчик-сталкер", "Stalker Scout", "Капюшон", "Hood", "Плащ", "Cloak"),
    ("stalker_l9_tracker", 9, 4, "light", "stalker", "Следопыт-сталкер", "Stalker Tracker", "Капюшон", "Hood", "Плащ", "Cloak"),
    ("stalker_l12_ranger", 12, 5, "medium", "stalker", "Рейнджер", "Ranger", "Капюшон", "Hood", "Плащ", "Cloak"),
    ("stalker_l15_shadow", 15, 6, "medium", "stalker", "Тень сталкера", "Stalker Shadow", "Капюшон", "Hood", "Плащ", "Cloak"),
    ("stalker_l18_nightowl", 18, 7, "light", "stalker", "Полуночник", "Nightowl", "Капюшон", "Hood", "Плащ", "Cloak"),
    ("stalker_l21_legend", 21, 8, "medium", "stalker", "Легенда", "Legend", "Капюшон", "Hood", "Плащ", "Cloak"),
    ("merc_l6_contractor", 6, 3, "medium", "mercenary", "Контрактник", "Contractor", "Шлем", "Helmet", "Куртка", "Jacket"),
    ("merc_l9_legionnaire", 9, 4, "heavy", "mercenary", "Легионер", "Legionnaire", "Шлем", "Helmet", "Куртка", "Jacket"),
    ("merc_l12_commando", 12, 5, "medium", "mercenary", "Коммандос", "Commando", "Кепка", "Cap", "Куртка", "Jacket"),
    ("merc_l15_veteran", 15, 6, "heavy", "mercenary", "Ветеран", "Veteran", "Шлем", "Helmet", "Куртка", "Jacket"),
    ("merc_l18_wardog", 18, 7, "medium", "mercenary", "Цепной пёс", "Wardog", "Шлем", "Helmet", "Куртка", "Jacket"),
    ("merc_l21_warlord", 21, 8, "heavy", "mercenary", "Военачальник", "Warlord", "Шлем", "Helmet", "Куртка", "Jacket"),
    ("medic_l6_orderly", 6, 3, "light", "medic", "Санитар", "Orderly", "Шапочка", "Cap", "Халат", "Coat"),
    ("medic_l9_fieldmedic", 9, 4, "light", "medic", "Полевой медик", "Field Medic", "Капюшон", "Hood", "Халат", "Coat"),
    ("medic_l12_surgeon", 12, 5, "medium", "medic", "Хирург", "Surgeon", "Капюшон", "Hood", "Халат", "Coat"),
    ("medic_l15_rescuer", 15, 6, "medium", "medic", "Спасатель", "Rescuer", "Шлем", "Helmet", "Куртка", "Jacket"),
    ("medic_l18_doctor", 18, 7, "light", "medic", "Врач", "Doctor", "Капюшон", "Hood", "Халат", "Coat"),
    ("medic_l21_archmedic", 21, 8, "medium", "medic", "Архимедик", "Archmedic", "Маска", "Mask", "Халат", "Coat"),
    ("trader_l6_peddler", 6, 3, "light", "trader", "Коробейник", "Peddler", "Шапка", "Cap", "Куртка", "Jacket"),
    ("trader_l9_merchant", 9, 4, "medium", "trader", "Купец", "Merchant", "Шапка", "Cap", "Куртка", "Jacket"),
    ("trader_l12_broker", 12, 5, "medium", "trader", "Брокер", "Broker", "Шляпа", "Hat", "Куртка", "Jacket"),
    ("trader_l15_magnate", 15, 6, "light", "trader", "Магнат", "Magnate", "Шапка", "Cap", "Куртка", "Jacket"),
    ("trader_l18_guildmaster", 18, 7, "medium", "trader", "Гильдейский мастер", "Guildmaster", "Капюшон", "Hood", "Куртка", "Jacket"),
    ("trader_l21_baron", 21, 8, "heavy", "trader", "Барон", "Baron", "Шляпа", "Hat", "Куртка", "Jacket"),
    ("scav_l6_ragpicker", 6, 3, "light", "scavenger", "Тряпичник", "Ragpicker", "Капюшон", "Hood", "Куртка", "Jacket"),
    ("scav_l9_forager", 9, 4, "light", "scavenger", "Сборщик", "Forager", "Капюшон", "Hood", "Куртка", "Jacket"),
    ("scav_l12_tinker", 12, 5, "medium", "scavenger", "Мастеровой", "Tinker", "Шлем", "Helmet", "Куртка", "Jacket"),
    ("scav_l15_salvager", 15, 6, "medium", "scavenger", "Старьёвщик", "Salvager", "Капюшон", "Hood", "Плащ", "Cloak"),
    ("scav_l18_junklord", 18, 7, "light", "scavenger", "Хлам-лорд", "Junklord", "Капюшон", "Hood", "Куртка", "Jacket"),
    ("scav_l21_archscav", 21, 8, "medium", "scavenger", "Архимусорщик", "Archscav", "Шлем", "Helmet", "Куртка", "Jacket"),
]

# Core combat set used as the 100% reference for each tier/weight.
TEMPLATE = {
    (3, "light"): "shade",
    (3, "medium"): "caravaner",
    (3, "heavy"): "smith",
    (4, "light"): "scout",
    (4, "medium"): "soldier",
    (4, "heavy"): "assault",
    (5, "light"): "ghillie",
    (5, "medium"): "operator",
    (5, "heavy"): "ironclad",
    (6, "light"): "pathfinder",
    (6, "medium"): "raider",
    (6, "heavy"): "titan",
    (7, "light"): "ghost",
    (7, "medium"): "centurion",
    (7, "heavy"): "fortress",
    (8, "light"): "phantom",
    (8, "medium"): "prototype",
    (8, "heavy"): "colossus",
}

PROFESSION_RU = {
    "psionik": "Псионик", "engineer": "Инженер", "stalker": "Сталкер",
    "mercenary": "Наёмник", "medic": "Медик", "trader": "Торговец",
    "scavenger": "Мусорщик",
}
PROFESSION_EN = {
    "psionik": "Psionik", "engineer": "Engineer", "stalker": "Stalker",
    "mercenary": "Mercenary", "medic": "Medic", "trader": "Trader",
    "scavenger": "Scavenger",
}

TIERS = {
    "psionik": [
        {"pieces": 3, "type": "psi_max_flat", "value": 8},
        {"pieces": 4, "type": "psi_damage_mult", "value": 1.1},
        {"pieces": 5, "type": "psi_heal_mult", "value": 1.15},
    ],
    "engineer": [
        {"pieces": 3, "type": "repair_discount", "value": 0.1},
        {"pieces": 4, "type": "armor", "value": 1},
        {"pieces": 5, "type": "upgrade_discount", "value": 0.15},
    ],
    "stalker": [
        {"pieces": 3, "type": "dodge", "value": 8},
        {"pieces": 4, "type": "ap", "value": 1},
        {"pieces": 5, "type": "stat", "value": 1},
    ],
    "mercenary": [
        {"pieces": 3, "type": "hp", "value": 15},
        {"pieces": 4, "type": "armor", "value": 1},
        {"pieces": 5, "type": "stat", "value": 1},
    ],
    "medic": [
        {"pieces": 3, "type": "hp", "value": 10},
        {"pieces": 4, "type": "dodge", "value": 5},
        {"pieces": 5, "type": "stat", "value": 1},
    ],
    "trader": [
        {"pieces": 3, "type": "hp", "value": 15},
        {"pieces": 4, "type": "ap", "value": 1},
        {"pieces": 5, "type": "stat", "value": 1},
    ],
    "scavenger": [
        {"pieces": 3, "type": "ap", "value": 1},
        {"pieces": 4, "type": "armor", "value": 1},
        {"pieces": 5, "type": "stat", "value": 1},
    ],
}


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
    missions_file = load("missions.json")
    ru = load("i18n/ru.json")
    en = load("i18n/en.json")

    items = {item["id"]: item for item in items_file["items"]}
    recipes = {recipe["id"]: recipe for recipe in recipes_file["recipes"]}
    sets = {entry["id"]: entry for entry in sets_file["sets"]}

    generated_prefixes = (
        "psi_l", "eng_l", "stalker_l", "merc_l", "medic_l", "trader_l", "scav_l",
    )
    generated_recipes = tuple(f"craft_{prefix}" for prefix in generated_prefixes)
    generated_blueprints = tuple(f"blueprint_{prefix}" for prefix in generated_prefixes)
    mission_rewards: dict[str, list[dict]] = {mission["id"]: mission["rewards"]["items"] for mission in missions_file["missions"]}
    for items_list in mission_rewards.values():
        items_list[:] = [entry for entry in items_list if not entry["itemId"].startswith("blueprint_")]

    def is_generated(item_id: str) -> bool:
        return item_id.startswith(generated_prefixes) or item_id.startswith(generated_blueprints)

    for item_id in [key for key in items if is_generated(key)]:
        del items[item_id]
    for recipe_id in [key for key in recipes if key.startswith(generated_recipes)]:
        del recipes[recipe_id]
    for set_id in [key for key in sets if key.startswith(generated_prefixes)]:
        del sets[set_id]

    recipes_by_output = {
        recipe["output"]["itemId"]: recipe for recipe in recipes.values()
    }

    for set_id, gate, tier, weight, profession, ru_name, en_name, head_ru, head_en, jacket_ru, jacket_en in SETS:
        template_set = sets[TEMPLATE[(tier, weight)]]
        template_items = {item_id: items[item_id] for item_id in template_set["items"]}
        set_items = []

        for slot in SLOTS:
            template_id, template = next(
                (item_id, items[item_id])
                for item_id in template_set["items"]
                if items[item_id]["slot"] == slot
            )
            item_id = f"{set_id}_{slot}"
            name_ru = {
                "head": head_ru,
                "torso": "Жилет",
                "jacket": jacket_ru,
                "legs": "Штаны",
                "boots": "Ботинки",
            }[slot]
            name_en = {
                "head": head_en,
                "torso": "Vest",
                "jacket": jacket_en,
                "legs": "Trousers",
                "boots": "Boots",
            }[slot]

            item = deepcopy(template)
            item["id"] = item_id
            item["nameKey"] = f"item.{item_id}.name"
            item["descriptionKey"] = f"item.{item_id}.desc"
            item["iconImage"] = f"/assets/icons/equipment/{item_id}.png"
            item["price"] = template["price"]
            item["durability"] = template["durability"]
            item["level"] = tier
            item["armor"] = {
                zone: max(1, int(value * 0.85)) if value else 0
                for zone, value in template["armor"].items()
            }
            item["requirements"] = deepcopy(template.get("requirements", {}))
            item["requirements"]["level"] = gate
            item["requirements"]["profession"] = profession
            item["tags"] = ["set", set_id, weight, f"profession:{profession}"]
            item["setId"] = set_id
            if profession == "psionik":
                energy_mult, rad_mult = 1.35, 1.15
            elif profession == "engineer":
                energy_mult, rad_mult = 1.05, 1.05
            elif weight == "light":
                energy_mult, rad_mult = 1.15, 0.9
            elif weight == "heavy":
                energy_mult, rad_mult = 0.7, 1.25
            else:
                energy_mult, rad_mult = 1.0, 1.0
            item["energyArmor"] = {
                zone: int(round(int(item["armor"].get(zone, 0)) * energy_mult))
                for zone in ("head", "torso", "arms", "legs")
            }
            item["radiationProtection"] = max(
                1, min(100, int(round((1 + tier * 1.2) * rad_mult)))
            )
            items[item_id] = item
            set_items.append(item_id)

            ru[f"item.{item_id}.name"] = f"{name_ru} «{ru_name}»"
            en[f"item.{item_id}.name"] = f"{name_en} “{en_name}”"
            ru[f"item.{item_id}.desc"] = (
                f"Элемент профессионального сета «{ru_name}». Слабее боевого, "
                f"но усиливает профессию «{PROFESSION_RU[profession]}»."
            )
            en[f"item.{item_id}.desc"] = (
                f"Part of the {en_name} profession set. Weaker than combat gear, "
                f"but it empowers the {PROFESSION_EN[profession]} profession."
            )

            template_recipe = recipes_by_output.get(template_id)
            if template_recipe is None:
                raise SystemExit(f"no template recipe for {template_id}")

            recipe_id = f"craft_{item_id}"
            recipe = deepcopy(template_recipe)
            recipe["id"] = recipe_id
            recipe["nameKey"] = f"recipe.{recipe_id}.name"
            recipe["descriptionKey"] = f"recipe.{recipe_id}.desc"
            recipe["requirements"] = {"level": gate, "profession": profession}
            recipe["output"] = {"itemId": item_id, "qty": 1}
            recipes[recipe_id] = recipe

            ru[f"recipe.{recipe_id}.name"] = f"Рецепт: {name_ru} «{ru_name}»"
            en[f"recipe.{recipe_id}.name"] = f"Recipe: {name_en} “{en_name}”"
            ru[f"recipe.{recipe_id}.desc"] = (
                f"Изготовление предмета «{name_ru} «{ru_name}»». "
                f"Доступно только профессии «{PROFESSION_RU[profession]}»."
            )
            en[f"recipe.{recipe_id}.desc"] = (
                f"Craft the {name_en} “{en_name}”. "
                f"Available only to the {PROFESSION_EN[profession]} profession."
            )

            # One blueprint per part: a single recipe, not the whole set.
            blueprint_id = f"blueprint_{item_id}"
            blueprint = {
                "id": blueprint_id,
                "type": "recipe",
                "nameKey": f"item.{blueprint_id}.name",
                "descriptionKey": f"item.{blueprint_id}.desc",
                "icon": "📜",
                "iconImage": f"/assets/icons/loot/scroll_{item_id}.png",
                "price": 1,
                "weight": 0.1,
                "rarity": "epic",
                "requirements": {"level": gate, "profession": profession},
                "durability": 100,
                "tags": ["blueprint", f"profession:{profession}"],
                "recipeId": f"craft_{item_id}",
            }
            items[blueprint_id] = blueprint
            ru[f"item.{blueprint_id}.name"] = f"Чертёж: {name_ru} «{ru_name}»"
            en[f"item.{blueprint_id}.name"] = f"Blueprint: {name_en} “{en_name}”"
            ru[f"item.{blueprint_id}.desc"] = (
                f"Одноразовый чертёж детали сета «{ru_name}». "
                f"Открывает рецепт «{name_ru}». Только для профессии "
                f"«{PROFESSION_RU[profession]}»."
            )
            en[f"item.{blueprint_id}.desc"] = (
                f"One-use blueprint for a {en_name} set part. Unlocks the "
                f"{name_en} recipe. {PROFESSION_EN[profession]} only."
            )

        sets[set_id] = {
            "id": set_id,
            "nameKey": f"armor_set.{set_id}.name",
            "level": tier,
            "weightClass": weight,
            "stat": template_set["stat"],
            "items": set_items,
            "profession": profession,
            "tiers": deepcopy(TIERS[profession]),
        }
        ru[f"armor_set.{set_id}.name"] = ru_name
        en[f"armor_set.{set_id}.name"] = en_name

    # Every part blueprint is also a military-office reward. Blueprints are
    # distributed round-robin across missions of the matching level band.
    mission_bands = {
        6: ["clear_ash_road", "rusty_factory_shift", "zarya_rail"],
        9: ["rescue_hostages", "pepel_convoy", "caravan_long_road"],
        12: ["rescue_hostages", "pepel_convoy", "caravan_long_road"],
        15: ["purge_lab", "rusty_silo", "zarya_command"],
        18: ["purge_lab", "rusty_silo", "zarya_command"],
        21: ["purge_lab", "rusty_silo", "zarya_command"],
    }
    cursor: dict[int, int] = {gate: 0 for gate in mission_bands}
    for set_id, gate, tier, weight, profession, ru_name, en_name, head_ru, head_en, jacket_ru, jacket_en in SETS:
        for slot in SLOTS:
            blueprint_id = f"blueprint_{set_id}_{slot}"
            missions = mission_bands[gate]
            target = missions[cursor[gate] % len(missions)]
            cursor[gate] += 1
            mission_rewards[target].append({"itemId": blueprint_id, "qty": 1})

    items_file["items"] = list(items.values())
    recipes_file["recipes"] = list(recipes.values())
    sets_file["sets"] = list(sets.values())

    save("items.json", items_file)
    save("recipes.json", recipes_file)
    save("armor-sets.json", sets_file)
    save("missions.json", missions_file)
    save("i18n/ru.json", ru)
    save("i18n/en.json", en)

    print(
        f"profession sets: {len(SETS)}; items added: {len(SETS) * 10}; "
        f"recipes added: {len(SETS) * 5}"
    )


if __name__ == "__main__":
    main()
