#!/usr/bin/env python3
"""v0.99: make pistols/shotguns/rifles/heavy/energy/plasma/Gauss distinct.

Idempotent data pass:
  * shotguns get `pellets: 8`;
  * Gauss weapons use the unique `rail` ammo (2mm EC) item, stocked in shops;
  * energy weapons are tagged `laser` or `plasma`;
  * armor gains per-zone `energyArmor` (ER) and explicit radiation protection;
  * weapon `apCost`/`reloadAp` are normalised to battle.json category costs;
  * legacy heavy machine guns gain the `machine_gun` tag and the improvised
    hand cannon loses it;
  * robot mobs hit energy, spore humanoids/mutants hit radiation;
  * runtime rail ammo icon and all v0.99 i18n keys are ensured.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
LOOT = ROOT / "client" / "assets" / "icons" / "loot"


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def save_json(path: Path, data) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    items_doc = load_json(DATA / "items.json")
    items = items_doc["items"]
    by_id = {item["id"]: item for item in items}
    armor_sets = load_json(DATA / "armor-sets.json")
    battle = load_json(DATA / "config" / "battle.json")
    shops_doc = load_json(DATA / "shops.json")
    mobs_doc = load_json(DATA / "mobs.json")
    ru = load_json(DATA / "i18n" / "ru.json")
    en = load_json(DATA / "i18n" / "en.json")

    set_of_item = {}
    for armor_set in armor_sets["sets"]:
        for item_id in armor_set["items"]:
            set_of_item[item_id] = armor_set

    shotguns = []
    gauss = []
    for item in items:
        if item.get("type") != "weapon":
            continue
        tags = list(item.get("tags", []))
        item["tags"] = tags
        category = item.get("weaponCategory")
        if "shotgun" in tags:
            item["pellets"] = 8
            shotguns.append(item["id"])
        # Legacy heavy guns were missing the machine-gun tag; the improvised
        # hand cannon is a single-shot launcher-like gun, not an MG.
        if item["id"] in {"machine_gun", "minigun"} and "machine_gun" not in tags:
            tags.append("machine_gun")
        if item["id"] == "scrap_hand_cannon":
            item["tags"] = [tag for tag in tags if tag != "machine_gun"]
        if "gauss" in tags:
            item["ammoType"] = "rail"
            gauss.append(item["id"])
        if category == "energy":
            # Plasma guns are the split-damage family; pure energy guns are lasers.
            plasma_ids = {"plasma_pistol", "plasma_carbine", "plasma_repeater", "plasma_cannon", "fusion_lance"}
            if item["id"] in plasma_ids:
                if "plasma" not in tags:
                    tags.append("plasma")
            else:
                if "laser" not in tags:
                    tags.append("laser")

    # v0.99: unique 2mm EC / rail ammo.
    if "ammo_rail" not in by_id:
        ammo = {
            "id": "ammo_rail",
            "type": "ammo",
            "nameKey": "item.ammo_rail.name",
            "descriptionKey": "item.ammo_rail.desc",
            "icon": "🔹",
            "iconImage": "/assets/icons/loot/ammo_rail.png",
            "price": 120,
            "weight": 0.05,
            "ammoType": "rail",
            "charges": 5,
            "damageBonus": 0,
            "requirements": {},
            "rarity": "rare",
            "durability": 1,
            "tags": ["rail"],
        }
        items.append(ammo)
        by_id["ammo_rail"] = ammo
    else:
        by_id["ammo_rail"]["ammoType"] = "rail"

    text_docs = {"ru": ru, "en": en}
    if "recipe.craft_ammo_rail.name" not in ru:
        ru["recipe.craft_ammo_rail.name"] = "Собрать 2 мм ЭМ-патроны"
        ru["recipe.craft_ammo_rail.desc"] = "Электромагнитные патроны для гаусс-оружия: электроника и стальные слитки."
        en["recipe.craft_ammo_rail.name"] = "Craft 2mm EC rounds"
        en["recipe.craft_ammo_rail.desc"] = "Electromagnetic rounds for Gauss weapons from electronics and steel ingots."
    recipes_doc = load_json(DATA / "recipes.json")
    if not any(recipe["id"] == "craft_ammo_rail" for recipe in recipes_doc["recipes"]):
        recipes_doc["recipes"].append({
            "id": "craft_ammo_rail",
            "nameKey": "recipe.craft_ammo_rail.name",
            "descriptionKey": "recipe.craft_ammo_rail.desc",
            "requirements": {"level": 9},
            "inputs": [
                {"itemId": "electronics", "qty": 1},
                {"itemId": "steel_ingot", "qty": 2},
            ],
            "output": {"itemId": "ammo_rail", "qty": 1},
            "craftTime": 0,
            "starter": False,
        })
        save_json(DATA / "recipes.json", recipes_doc)
    training_doc = load_json(DATA / "training.json")
    if not any(offer["recipeId"] == "craft_ammo_rail" for offer in training_doc["offers"]):
        training_doc["offers"].append({"recipeId": "craft_ammo_rail", "price": 180})
        save_json(DATA / "training.json", training_doc)

    # Add rail ammo stock to every shop, once.
    for shop in shops_doc["shops"]:
        if not any(entry["itemId"] == "ammo_rail" for entry in shop["stock"]):
            shop["stock"].append({"itemId": "ammo_rail", "baseQty": 3})

    # v0.99: armor DR/ER/RR. Existing `armor` remains physical DR per zone.
    for item in items:
        if item.get("type") != "armor":
            continue
        level = int(item.get("level", 1))
        armor_set = set_of_item.get(item["id"])
        weight = armor_set["weightClass"] if armor_set else "medium"
        profession = armor_set.get("profession") if armor_set else None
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
        armor = item.get("armor", {})
        item["energyArmor"] = {
            zone: int(round(int(armor.get(zone, 0)) * energy_mult))
            for zone in ("head", "torso", "arms", "legs")
        }
        item["radiationProtection"] = max(
            1, min(100, int(round((1 + level * 1.2) * rad_mult)))
        )

    # v0.99: align item AP displays with the engine's category table.
    shoot_key = {
        "light": "shootLight", "medium": "shootMedium", "heavy": "shootHeavy",
        "sniper": "shootSniper", "melee": "shootMelee", "flare": "shootFlare",
        "energy": "shootEnergy",
    }
    reload_key = {
        "light": "reloadLight", "medium": "reloadMedium", "heavy": "reloadHeavy",
        "sniper": "reloadSniper", "melee": "reloadLight", "flare": "reloadFlare",
        "energy": "reloadEnergy",
    }
    for item in items:
        if item.get("type") != "weapon":
            continue
        category = item.get("weaponCategory")
        item["apCost"] = battle["apCosts"][shoot_key[category]]
        item["reloadAp"] = battle["apCosts"][reload_key[category]]

    # v0.99: enemy damage types: robots = energy, spore humanoids/mutants = radiation.
    for mob in mobs_doc["mobs"]:
        tags = set(mob.get("tags", []))
        attack = mob.get("attack")
        if not attack:
            continue
        if "robot" in tags:
            attack["damageType"] = "energy"
        elif "spore" in tags and ("humanoid" in tags or "undead" in tags):
            attack["damageType"] = "radiation"
        else:
            attack.pop("damageType", None)

    # Runtime icon for rail ammo (recoloured 96x96 pack icon).
    rail_icon = LOOT / "ammo_rail.png"
    if not rail_icon.exists():
        source = LOOT / "ammo_energy.png"
        image = Image.open(source).convert("RGBA")
        arr = np.array(image).astype(np.int16)
        # Shift the energy cell's warm/cyan palette toward cold railgun blue.
        r, g, b, a = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
        arr[..., 0] = np.clip(r * 0.55, 0, 255)
        arr[..., 1] = np.clip(g * 0.85, 0, 255)
        arr[..., 2] = np.clip(b * 1.25 + 20, 0, 255)
        arr[..., 3] = a
        Image.fromarray(arr.astype(np.uint8), "RGBA").save(rail_icon, optimize=True)

    add_i18n = {
        "item.ammo_rail.name": ("2 мм ЭМ-патрон", "2mm EC round"),
        "item.ammo_rail.desc": (
            "Редкий электромагнитный патрон для гаусс-оружия. Требует точного заряда.",
            "Rare electromagnetic cartridge for Gauss weapons. Demands a charged shot.",
        ),
        "recipe.craft_ammo_rail.name": ("Собрать 2 мм ЭМ-патроны", "Craft 2mm EC rounds"),
        "recipe.craft_ammo_rail.desc": (
            "Электромагнитные патроны для гаусс-оружия: электроника и стальные слитки.",
            "Electromagnetic rounds for Gauss weapons from electronics and steel ingots.",
        ),
        "battle.effect.suppressed": ("Подавление: точность −10", "Suppressed: accuracy −10"),
        "battle.log.gauss_uncharged": (
            "{weapon} без заряда: урон снижен.",
            "{weapon} uncharged: reduced damage.",
        ),
        "ui.item.pellets": ("×{n} дробин", "×{n} pellets"),
        "ui.item.energy_armor": ("Энерг.:", "Energy:"),
        "ui.item.radiation_armor": ("Радиация: {n}%", "Radiation: {n}%"),
        "ui.item.ammo_effect.plasma": ("физ.+энерг.", "phys.+energy"),
        "ui.item.ammo_effect.gauss": ("заряд от прицела", "charged by aiming"),
        "ui.item.ammo_effect.laser": ("энерг.", "energy"),
    }
    for key, (ru_value, en_value) in add_i18n.items():
        if key not in ru:
            ru[key] = ru_value
        if key not in en:
            en[key] = en_value

    save_json(DATA / "items.json", items_doc)
    save_json(DATA / "shops.json", shops_doc)
    save_json(DATA / "mobs.json", mobs_doc)
    save_json(DATA / "i18n" / "ru.json", ru)
    save_json(DATA / "i18n" / "en.json", en)
    print(
        f"shotguns={len(shotguns)} gauss={len(gauss)} items={len(items)} "
        f"mob energy/rad={sum(1 for m in mobs_doc['mobs'] if m.get('attack', {}).get('damageType'))}"
    )


if __name__ == "__main__":
    main()
