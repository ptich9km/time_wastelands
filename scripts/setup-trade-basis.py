#!/usr/bin/env python3
"""Set up the resource-shop trade basis and the four one-use recipe networks.

This is the signature economic foundation of the game:
  * NPC shops stock only basic resources/ingredients; their quantities scale
    with city prosperity at runtime.
  * Every craftable weapon/armor/backpack has a recipe and a one-use scroll.
  * Level 1-6 general weapons and armor scrolls are sold by the Library.
  * Faction weapons and faction armor scrolls are sold at faction bases for
    reputation and front (enemy) tokens.
  * Remaining item/weapon recipes rotate at enlistment offices for operation
    tokens + army tags; the static store sells ready medical/ammo supplies.
  * Energy/plasma/Gauss scrolls are sold by the Integral Institute for circle
    reputation and circle tokens.

Run before scripts/gen-notebook-blueprints.py.
"""

from __future__ import annotations

import json
import shutil
from copy import deepcopy
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
EQUIP_ICONS = ROOT / "client" / "assets" / "icons" / "equipment"
LOOT_ICONS = ROOT / "client" / "assets" / "icons" / "loot"

SLOTS = ["head", "torso", "jacket", "legs", "boots"]
SLOT_RU = {"head": "Шлем", "torso": "Жилет", "jacket": "Куртка", "legs": "Штаны", "boots": "Ботинки"}
SLOT_EN = {"head": "Helmet", "torso": "Vest", "jacket": "Jacket", "legs": "Trousers", "boots": "Boots"}
FACTIONS = {
    "soviet": ("СССР", "Soviet", "Советская", "Soviet"),
    "usa": ("США", "USA", "Американская", "American"),
    "europe": ("Европа", "Europe", "Европейская", "European"),
    "china": ("Китай", "China", "Китайская", "Chinese"),
}
FACTION_ARMOR = [
    ("light", 3, 5, "shade", "лёгкий", "light"),
    ("medium", 4, 9, "soldier", "средний", "medium"),
    ("heavy", 5, 13, "ironclad", "тяжёлый", "heavy"),
]

FACTION_TIER_TOKENS = {1: 1, 2: 2, 3: 3, 4: 5, 5: 8, 6: 12, 7: 18, 8: 25}
FACTION_TIER_REP = {1: 0, 2: 0, 3: 0, 4: 10, 5: 20, 6: 25, 7: 30, 8: 40}
LAB_TIER_TOKENS = {1: 1, 2: 2, 3: 3, 4: 5, 5: 8, 6: 12, 7: 18, 8: 25}

RESOURCE_STOCK = [
    ("scrap_metal", 8),
    ("polymer", 5),
    ("wood", 7),
    ("sulfur", 4),
    ("plant_fiber", 5),
    ("leather", 4),
    ("resin", 4),
    ("coal", 4),
    ("chemicals", 3),
    ("electronics", 2),
    ("energy_cell", 2),
    ("rare_crystal", 1),
    ("wild_mushroom", 4),
    ("wasteland_berries", 4),
    ("edible_roots", 4),
    ("wild_herbs", 3),
    ("mutant_egg", 2),
    ("raw_meat", 3),
    ("fat_grubs", 3),
    ("clean_water", 4),
    ("leather_medium", 1),
    ("steel_ingot", 1),
    ("heavy_alloy", 1),
    ("leather_heavy", 1),
]


def load(name: str):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def save(name: str, payload) -> None:
    (DATA / name).write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def add_i18n(ru: dict, en: dict, key: str, ru_value: str, en_value: str) -> None:
    if key not in ru:
        ru[key] = ru_value
    if key not in en:
        en[key] = en_value


def is_faction_item(item: dict) -> bool:
    return any(tag.startswith("faction:") for tag in item.get("tags", []))


def is_lab_weapon(item: dict) -> bool:
    return item["type"] == "weapon" and (
        item.get("weaponCategory") == "energy" or "gauss" in item.get("tags", [])
    )


def gate_of(item: dict) -> int:
    return int((item.get("requirements") or {}).get("level", 1))


def make_recipe_inputs(item: dict, by_id: dict) -> list[dict]:
    gate = gate_of(item)
    price = int(item.get("price", 50))
    if gate <= 6:
        base = [("scrap_metal", 8), ("wood", 6), ("leather", 12), ("thread", 7)]
    elif gate <= 14:
        base = [("steel_ingot", 32), ("leather_medium", 48), ("polymer", 12), ("coal", 12)]
    else:
        base = [("heavy_alloy", 160), ("leather_heavy", 240), ("electronics", 60), ("rare_crystal", 500)]
    target = max(12, int(price * 0.18))
    inputs: list[dict] = []
    total = 0
    for item_id, unit in base:
        if item_id not in by_id:
            continue
        qty = min(12, max(1, (target - total + unit - 1) // unit))
        if qty <= 0:
            continue
        inputs.append({"itemId": item_id, "qty": qty})
        total += unit * qty
        if total >= target or len(inputs) >= 4:
            break
    if not inputs:
        inputs = [{"itemId": "scrap_metal", "qty": 2}]
    return inputs


def ensure_recipe_and_scroll(
    item: dict,
    by_id: dict,
    recipes: list,
    recipe_by_id: dict,
    recipe_by_output: dict,
    ru: dict,
    en: dict,
    scroll_source: str,
) -> tuple[dict, dict]:
    item_id = item["id"]
    gate = gate_of(item)
    recipe = recipe_by_output.get(item_id)
    if recipe is None:
        recipe_id = f"craft_{item_id}"
        if recipe_id in recipe_by_id:
            suffix = 2
            while f"{recipe_id}_{suffix}" in recipe_by_id:
                suffix += 1
            recipe_id = f"{recipe_id}_{suffix}"
        name_ru = ru.get(item["nameKey"], item_id)
        name_en = en.get(item["nameKey"], item_id)
        requirements = {"level": gate}
        profession = (item.get("requirements") or {}).get("profession")
        if profession:
            requirements["profession"] = profession
        recipe = {
            "id": recipe_id,
            "nameKey": f"recipe.{recipe_id}.name",
            "descriptionKey": f"recipe.{recipe_id}.desc",
            "requirements": requirements,
            "inputs": make_recipe_inputs(item, by_id),
            "output": {"itemId": item_id, "qty": 1},
            "craftTime": 30,
            "starter": False,
        }
        recipes.append(recipe)
        recipe_by_id[recipe_id] = recipe
        recipe_by_output[item_id] = recipe
        add_i18n(ru, en, f"recipe.{recipe_id}.name", f"Собрать: {name_ru}", f"Craft: {name_en}")
        add_i18n(
            ru,
            en,
            f"recipe.{recipe_id}.desc",
            f"Изготовление предмета «{name_ru}».",
            f"Craft the {name_en}.",
        )

    scroll = next(
        (
            entry
            for entry in by_id.values()
            if entry.get("type") == "recipe" and entry.get("recipeId") == recipe["id"]
        ),
        None,
    )
    if scroll is None:
        scroll_id = f"recipe_{item_id}"
        suffix = 2
        while scroll_id in by_id:
            scroll_id = f"recipe_{item_id}_{suffix}"
            suffix += 1
        rarity = "uncommon" if gate <= 4 else "rare" if gate <= 14 else "epic"
        scroll = {
            "id": scroll_id,
            "type": "recipe",
            "recipeId": recipe["id"],
            "nameKey": f"item.{scroll_id}.name",
            "descriptionKey": f"item.{scroll_id}.desc",
            "icon": "📜",
            "iconImage": f"/assets/icons/loot/scroll_{item_id}.png",
            "price": 1,
            "weight": 0.1,
            "rarity": rarity,
            "requirements": {"level": gate},
            "durability": 1,
            "tags": ["recipe", "one_shot", scroll_source] if scroll_source in ("library", "lab") else ["recipe", "one_shot"],
            **({"requirements": {"level": gate, "profession": item["requirements"]["profession"]}} if (item.get("requirements") or {}).get("profession") else {}),
        }
        by_id[scroll["id"]] = scroll
        item_list_append(by_id, scroll)
        recipe_id = recipe["id"]
        recipe = recipe_by_id[recipe_id]
        name_ru = ru.get(item["nameKey"], item_id)
        name_en = en.get(item["nameKey"], item_id)
        add_i18n(ru, en, f"item.{scroll_id}.name", f"Чертёж: {name_ru}", f"Blueprint: {name_en}")
        add_i18n(
            ru,
            en,
            f"item.{scroll_id}.desc",
            f"Одноразовый чертёж: позволяет собрать «{name_ru}» один раз.",
            f"One-use blueprint: lets you craft {name_en} once.",
        )
    return recipe, scroll


_EXTRA_ITEMS: list[dict] = []


def item_list_append(by_id: dict, item: dict) -> None:
    _EXTRA_ITEMS.append(item)


def main() -> None:
    _EXTRA_ITEMS.clear()
    items_doc = load("items.json")
    recipes_doc = load("recipes.json")
    sets_doc = load("armor-sets.json")
    shops_doc = load("shops.json")
    training_doc = load("training.json")
    ru = load("i18n/ru.json")
    en = load("i18n/en.json")

    items_list = list(items_doc["items"])
    by_id = {item["id"]: item for item in items_list}
    recipes = list(recipes_doc["recipes"])
    recipe_by_id = {recipe["id"]: recipe for recipe in recipes}
    recipe_by_output = {recipe["output"]["itemId"]: recipe for recipe in recipes}
    sets = list(sets_doc["sets"])
    set_by_id = {entry["id"]: entry for entry in sets}

    # ------------------------------------------------------------------
    # 0. Incendiary ammo (office store supply + craftable premium ammo).
    # ------------------------------------------------------------------
    if "ammo_incendiary" not in by_id:
        incendiary = {
            "id": "ammo_incendiary",
            "type": "ammo",
            "nameKey": "item.ammo_incendiary.name",
            "descriptionKey": "item.ammo_incendiary.desc",
            "icon": "🔥",
            "iconImage": "/assets/icons/loot/ammo_incendiary.png",
            "price": 180,
            "weight": 0.06,
            "ammoType": "medium",
            "charges": 8,
            "damageBonus": 4,
            "penBonus": 5,
            "requirements": {},
            "rarity": "rare",
            "durability": 1,
            "tags": ["incendiary", "fire"],
        }
        items_list.append(incendiary)
        by_id[incendiary["id"]] = incendiary
        add_i18n(
            ru,
            en,
            "item.ammo_incendiary.name",
            "Зажигательные патроны",
            "Incendiary rounds",
        )
        add_i18n(
            ru,
            en,
            "item.ammo_incendiary.desc",
            "Средние патроны с зажигательным составом: поджигают цель при попадании.",
            "Medium rounds with an incendiary charge: set the target on fire on hit.",
        )
        src_icon = LOOT_ICONS / "ammo_ap.png"
        dst_icon = LOOT_ICONS / "ammo_incendiary.png"
        if src_icon.exists() and not dst_icon.exists():
            shutil.copyfile(src_icon, dst_icon)
    if "craft_ammo_incendiary" not in recipe_by_id:
        recipe = {
            "id": "craft_ammo_incendiary",
            "nameKey": "recipe.craft_ammo_incendiary.name",
            "descriptionKey": "recipe.craft_ammo_incendiary.desc",
            "requirements": {"level": 5},
            "inputs": [
                {"itemId": "ammo_medium", "qty": 2},
                {"itemId": "coal", "qty": 2},
                {"itemId": "chemicals", "qty": 2},
            ],
            "output": {"itemId": "ammo_incendiary", "qty": 1},
            "craftTime": 0,
            "starter": False,
        }
        recipes.append(recipe)
        recipe_by_id[recipe["id"]] = recipe
        recipe_by_output["ammo_incendiary"] = recipe
        add_i18n(ru, en, "recipe.craft_ammo_incendiary.name", "Собрать: Зажигательные патроны", "Craft: Incendiary rounds")
        add_i18n(
            ru,
            en,
            "recipe.craft_ammo_incendiary.desc",
            "Снаряжение зажигательных патронов из средних патронов, угля и химикатов.",
            "Assemble incendiary rounds from medium rounds, coal and chemicals.",
        )

    # ------------------------------------------------------------------
    # 1. Faction armor sets (4 factions x light/medium/heavy = 12 sets).
    # ------------------------------------------------------------------
    faction_prefix = "faction_"
    for set_id in [key for key in set_by_id if key.startswith(faction_prefix) and any(key == f"faction_{f}_{c}" for f in FACTIONS for c, *_ in FACTION_ARMOR)]:
        del set_by_id[set_id]
    for item_id in [key for key in by_id if key.startswith(faction_prefix)]:
        by_id.pop(item_id, None)
    items_list[:] = [item for item in items_list if not item["id"].startswith(faction_prefix)]
    for recipe_id in [key for key in recipe_by_id if key.startswith(f"craft_{faction_prefix}")]:
        recipe_by_id.pop(recipe_id, None)
        recipes[:] = [r for r in recipes if r["id"] != recipe_id]
    for set_id in [key for key in set_by_id if key.startswith("faction_")]:
        set_by_id.pop(set_id, None)
    sets[:] = [s for s in sets if not s["id"].startswith("faction_")]

    faction_armor_items: list[dict] = []
    for faction, (fac_ru, fac_en, fac_adj_ru, fac_adj_en) in FACTIONS.items():
        for weight, tier, gate, template_set_id, weight_ru, weight_en in FACTION_ARMOR:
            template_set = set_by_id[template_set_id]
            set_id = f"faction_{faction}_{weight}"
            template_items_by_slot = {by_id[iid]["slot"]: by_id[iid] for iid in template_set["items"]}
            set_items: list[str] = []
            for slot in SLOTS:
                template = template_items_by_slot[slot]
                template_id = template["id"]
                item_id = f"{set_id}_{slot}"
                item = deepcopy(template)
                item["id"] = item_id
                item["nameKey"] = f"item.{item_id}.name"
                item["descriptionKey"] = f"item.{item_id}.desc"
                item["iconImage"] = f"/assets/icons/equipment/{item_id}.png"
                item["requirements"] = deepcopy(template.get("requirements", {}))
                item["requirements"].pop("profession", None)
                item["requirements"]["level"] = gate
                item["tags"] = ["set", set_id, weight, f"faction:{faction}"]
                item["setId"] = set_id
                item["price"] = template["price"]
                item["level"] = tier
                by_id[item_id] = item
                items_list.append(item)
                faction_armor_items.append(item)
                set_items.append(item_id)
                ru[f"item.{item_id}.name"] = f"{SLOT_RU[slot]} «{fac_adj_ru} {weight_ru}»"
                en[f"item.{item_id}.name"] = f"{SLOT_EN[slot]} “{fac_adj_en} {weight_en}”"
                ru[f"item.{item_id}.desc"] = (
                    f"Элемент {fac_adj_ru.lower()} фракционной брони ({weight_ru} класс)."
                )
                en[f"item.{item_id}.desc"] = f"Part of the {fac_adj_en.lower()} faction armor ({weight_en} class)."
                src = EQUIP_ICONS / f"{template_id}.png"
                dst = EQUIP_ICONS / f"{item_id}.png"
                if src.exists() and not dst.exists():
                    shutil.copyfile(src, dst)
                template_recipe = recipe_by_output.get(template_id)
                if template_recipe is None:
                    raise SystemExit(f"missing template recipe for {template_id}")
                recipe_id = f"craft_{item_id}"
                recipe = deepcopy(template_recipe)
                recipe["id"] = recipe_id
                recipe["nameKey"] = f"recipe.{recipe_id}.name"
                recipe["descriptionKey"] = f"recipe.{recipe_id}.desc"
                recipe["requirements"] = {"level": gate}
                recipe["output"] = {"itemId": item_id, "qty": 1}
                recipe["starter"] = False
                recipes.append(recipe)
                recipe_by_id[recipe_id] = recipe
                recipe_by_output[item_id] = recipe
                ru[f"recipe.{recipe_id}.name"] = f"Рецепт: {SLOT_RU[slot]} «{fac_adj_ru} {weight_ru}»"
                en[f"recipe.{recipe_id}.name"] = f"Recipe: {SLOT_EN[slot]} “{fac_adj_en} {weight_en}”"
                ru[f"recipe.{recipe_id}.desc"] = f"Изготовление предмета «{SLOT_RU[slot]} «{fac_adj_ru} {weight_ru}»»."
                en[f"recipe.{recipe_id}.desc"] = f"Craft {SLOT_EN[slot]} “{fac_adj_en} {weight_en}”."
            set_entry = {
                "id": set_id,
                "nameKey": f"armor_set.{set_id}.name",
                "level": tier,
                "weightClass": weight,
                "stat": template_set["stat"],
                "items": set_items,
                "faction": faction,
            }
            sets.append(set_entry)
            set_by_id[set_id] = set_entry
            ru[f"armor_set.{set_id}.name"] = f"{fac_adj_ru} броня ({weight_ru})"
            en[f"armor_set.{set_id}.name"] = f"{fac_adj_en} armor ({weight_en})"

    # Throwing knives lost their old shop shelf; give them a real craft source.
    if "throwing_knife" in by_id and "craft_throwing_knife" not in recipe_by_id:
        recipe = {
            "id": "craft_throwing_knife",
            "nameKey": "recipe.craft_throwing_knife.name",
            "descriptionKey": "recipe.craft_throwing_knife.desc",
            "requirements": {"level": 1},
            "inputs": [
                {"itemId": "scrap_metal", "qty": 3},
                {"itemId": "wood", "qty": 1},
            ],
            "output": {"itemId": "throwing_knife", "qty": 1},
            "craftTime": 0,
            "starter": False,
        }
        recipes.append(recipe)
        recipe_by_id[recipe["id"]] = recipe
        recipe_by_output["throwing_knife"] = recipe
        add_i18n(ru, en, "recipe.craft_throwing_knife.name", "Собрать: Метательный нож", "Craft: Throwing knife")
        add_i18n(
            ru,
            en,
            "recipe.craft_throwing_knife.desc",
            "Простой метательный нож из куска металла и дерева.",
            "A simple throwing knife from scrap metal and wood.",
        )

    # Rebuild lookups after adding faction armor.
    by_id = {item["id"]: item for item in items_list}
    recipe_by_output = {recipe["output"]["itemId"]: recipe for recipe in recipes}

    # ------------------------------------------------------------------
    # 2. Ensure every gear item has a recipe and a one-use scroll, and tag
    #    the scroll with its institution.
    # ------------------------------------------------------------------
    gear_items = [
        item
        for item in items_list
        if item["type"] in ("weapon", "armor", "backpack")
        and "gm" not in item.get("tags", [])
        and not item["id"].startswith("gm_")
        and item["id"] != "gm_backpack"
    ]
    for item in gear_items:
        if is_faction_item(item):
            source = "faction"
        elif is_lab_weapon(item):
            source = "lab"
        elif item["type"] in ("weapon", "armor") and gate_of(item) <= 6:
            source = "library"
        else:
            source = "office"
        recipe, scroll = ensure_recipe_and_scroll(
            item, by_id, recipes, recipe_by_id, recipe_by_output, ru, en,
            "library" if source == "library" else ("lab" if source == "lab" else "office"),
        )
        # Normalize scroll tags: exactly one owner source tag.
        tags = [t for t in scroll.get("tags", []) if t not in ("library", "lab")]
        tags = [t for t in tags if not t.startswith("faction:")]
        if source == "faction":
            faction_tag = next(t for t in item["tags"] if t.startswith("faction:"))
            tags.append(faction_tag)
        elif source == "lab":
            tags.append("lab")
        elif source == "library":
            tags.append("library")
        # Preserve profession/set tags and base tags.
        for base in ("recipe", "one_shot", "blueprint"):
            if base not in tags and (base != "blueprint" or scroll["id"].startswith("blueprint_")):
                if base == "recipe" and scroll["id"].startswith("blueprint_"):
                    continue
                tags.append(base)
        # Keep deterministic order for text diffs.
        ordered: list[str] = []
        for preferred in ("recipe", "blueprint", "one_shot", "library", "lab"):
            if preferred in tags and preferred not in ordered:
                ordered.append(preferred)
        for tag in tags:
            if tag not in ordered:
                ordered.append(tag)
        scroll["tags"] = ordered
        scroll["recipeId"] = recipe["id"]
        scroll["requirements"] = {"level": gate_of(item)}
        if (item.get("requirements") or {}).get("profession"):
            scroll["requirements"]["profession"] = item["requirements"]["profession"]
        scroll["iconImage"] = f"/assets/icons/loot/scroll_{item['id']}.png"
        # Keep the recipe gate in sync with the item gate.
        recipe["requirements"] = {"level": gate_of(item)}
        if (item.get("requirements") or {}).get("profession"):
            recipe["requirements"]["profession"] = item["requirements"]["profession"]

    if "craft_throwing_knife" in recipe_by_id:
        recipe_by_id["craft_throwing_knife"]["inputs"] = [
            {"itemId": "scrap_metal", "qty": 3},
            {"itemId": "wood", "qty": 1},
        ]

    # Every armor recipe keeps the textile chain (thread) and never consumes
    # raw hides directly; crafted armor uses tanned leather.
    for recipe in recipes:
        output_item = by_id.get(recipe["output"]["itemId"])
        if not output_item or output_item["type"] != "armor":
            continue
        inputs = list(recipe["inputs"])
        filtered = [entry for entry in inputs if entry["itemId"] != "rat_pelt"]
        if not any(entry["itemId"] == "thread" for entry in filtered):
            if len(filtered) >= 6:
                filtered[-1] = {"itemId": "thread", "qty": 1}
            else:
                filtered.append({"itemId": "thread", "qty": 1})
        recipe["inputs"] = filtered

    # Re-index items/scrolls after appending new ones.
    items_list.extend(_EXTRA_ITEMS)
    _EXTRA_ITEMS.clear()
    by_id = {item["id"]: item for item in items_list}
    recipe_by_id = {recipe["id"]: recipe for recipe in recipes}
    recipe_by_output = {recipe["output"]["itemId"]: recipe for recipe in recipes}

    # ------------------------------------------------------------------
    # 3. Library catalog: non-faction, non-lab weapons/armor, gate 1-6.
    # ------------------------------------------------------------------
    library_offers = []
    for item in sorted(gear_items, key=lambda row: (gate_of(row), row["type"], row["id"])):
        if item["type"] not in ("weapon", "armor"):
            continue
        if is_faction_item(item) or is_lab_weapon(item):
            continue
        if gate_of(item) > 6:
            continue
        recipe = recipe_by_output[item["id"]]
        scroll = next(
            entry for entry in items_list
            if entry.get("type") == "recipe" and entry.get("recipeId") == recipe["id"]
        )
        price = max(30, int(round(item["price"] * 0.25 / 5.0)) * 5)
        library_offers.append({
            "itemId": scroll["id"],
            "recipeId": recipe["id"],
            "outputId": item["id"],
            "tier": item.get("level", 1),
            "price": price,
        })
    save("library-blueprints.json", {"version": "1.0", "offers": library_offers})

    # ------------------------------------------------------------------
    # 4. Faction blueprints: every faction weapon and every faction armor.
    # ------------------------------------------------------------------
    faction_offers = []
    for item in sorted(
        [row for row in gear_items if is_faction_item(row)],
        key=lambda row: (row["type"], gate_of(row), row.get("level", 1), row["id"]),
    ):
        recipe = recipe_by_output[item["id"]]
        scroll = next(
            entry for entry in items_list
            if entry.get("type") == "recipe" and entry.get("recipeId") == recipe["id"]
        )
        tier = int(item.get("level", 1))
        faction_id = next(t for t in item["tags"] if t.startswith("faction:"))[len("faction:"):]
        offer = {
            "factionId": faction_id,
            "itemId": scroll["id"],
            "recipeId": recipe["id"],
            "tier": tier,
            "tokenPrice": FACTION_TIER_TOKENS.get(tier, tier),
            "reputation": FACTION_TIER_REP.get(tier, min(40, tier * 5)),
        }
        if item["type"] == "weapon":
            offer["weaponId"] = item["id"]
        else:
            offer["armorId"] = item["id"]
        faction_offers.append(offer)
    save("faction-blueprints.json", {"version": "1.0", "offers": faction_offers})

    # ------------------------------------------------------------------
    # 5. Lab catalog: reputation + circle tokens (not money).
    # ------------------------------------------------------------------
    lab_doc = load("lab-blueprints.json")
    lab_offers = []
    for offer in lab_doc["offers"]:
        tier = int(offer["tier"])
        new_offer = {
            "itemId": offer["itemId"],
            "recipeId": offer["recipeId"],
            "weaponId": offer["weaponId"],
            "tier": tier,
            "tokenPrice": LAB_TIER_TOKENS.get(tier, tier),
            "guildId": offer["guildId"],
            "reputation": offer["reputation"],
            "series": offer["series"],
        }
        lab_offers.append(new_offer)
    save("lab-blueprints.json", {"version": "1.0", "offers": lab_offers})

    # ------------------------------------------------------------------
    # 6. Enlistment office supplies: medkits, ammo, stimulants, AP/incendiary.
    # ------------------------------------------------------------------
    store_offers = [
        {"id": "medkit_bundle", "itemId": "medkit", "qty": 2, "price": 5},
        {"id": "big_medkit_bundle", "itemId": "big_medkit", "qty": 1, "price": 12},
        {"id": "large_medkit_bundle", "itemId": "large_medkit", "qty": 1, "price": 8},
        {"id": "bandage_bundle", "itemId": "bandage", "qty": 5, "price": 3},
        {"id": "ammo_light_bundle", "itemId": "ammo_light", "qty": 2, "price": 4},
        {"id": "ammo_medium_bundle", "itemId": "ammo_medium", "qty": 2, "price": 8},
        {"id": "ammo_heavy_bundle", "itemId": "ammo_heavy", "qty": 2, "price": 10},
        {"id": "ammo_ap_bundle", "itemId": "ammo_ap", "qty": 1, "price": 15},
        {"id": "ammo_incendiary_bundle", "itemId": "ammo_incendiary", "qty": 1, "price": 12},
        {"id": "ammo_flare_bundle", "itemId": "ammo_flare", "qty": 3, "price": 4},
        {"id": "ammo_rail_bundle", "itemId": "ammo_rail", "qty": 1, "price": 12},
        {"id": "ammo_energy_bundle", "itemId": "ammo_energy", "qty": 1, "price": 12},
        {"id": "stimpack_bundle", "itemId": "stimpack", "qty": 1, "price": 12},
        {"id": "super_stimpack_bundle", "itemId": "super_stimpack", "qty": 1, "price": 20},
        {"id": "stimulant_bundle", "itemId": "stimulant", "qty": 1, "price": 14},
        {"id": "combat_stim_bundle", "itemId": "combat_stim", "qty": 2, "price": 10},
    ]
    save("mission-store.json", {"version": "1.0", "offers": store_offers})

    # ------------------------------------------------------------------
    # 7. Training keeps only non-gear recipes; gear is one-use only now.
    # ------------------------------------------------------------------
    kept_training = []
    seen_recipe: set[str] = set()
    for offer in training_doc["offers"]:
        recipe = recipe_by_id.get(offer["recipeId"])
        if not recipe:
            continue
        output = by_id.get(recipe["output"]["itemId"])
        if not output:
            continue
        if output["type"] in ("weapon", "armor", "backpack"):
            continue
        if offer["recipeId"] in seen_recipe:
            continue
        seen_recipe.add(offer["recipeId"])
        kept_training.append(offer)
    # Add the incendiary ammo and throwing knife recipes to training if missing.
    if "craft_ammo_incendiary" not in seen_recipe:
        kept_training.append({"recipeId": "craft_ammo_incendiary", "price": 180})
        seen_recipe.add("craft_ammo_incendiary")
    if "craft_throwing_knife" not in seen_recipe:
        kept_training.append({"recipeId": "craft_throwing_knife", "price": 40})
        seen_recipe.add("craft_throwing_knife")
    save("training.json", {"version": "1.0", "offers": kept_training})

    # ------------------------------------------------------------------
    # 8. Shops sell basic resources and ingredients only.
    # ------------------------------------------------------------------
    for shop in shops_doc["shops"]:
        shop["stock"] = [
            {"itemId": item_id, "baseQty": qty}
            for item_id, qty in RESOURCE_STOCK
            if item_id in by_id
        ]
        shop.pop("starterWeaponId", None)
    save("shops.json", shops_doc)

    # ------------------------------------------------------------------
    # Save all data files.
    # ------------------------------------------------------------------
    items_doc["items"] = items_list
    recipes_doc["recipes"] = recipes
    sets_doc["sets"] = sets
    save("items.json", items_doc)
    save("recipes.json", recipes_doc)
    save("armor-sets.json", sets_doc)
    save("i18n/ru.json", ru)
    save("i18n/en.json", en)

    print(
        f"library offers: {len(library_offers)}, faction offers: {len(faction_offers)}, "
        f"lab offers: {len(lab_offers)}, training offers: {len(kept_training)}, "
        f"items: {len(items_list)}, recipes: {len(recipes)}, sets: {len(sets)}"
    )


if __name__ == "__main__":
    main()
