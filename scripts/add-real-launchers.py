#!/usr/bin/env python3
"""v0.36: real rocket launchers instead of the five fictional ones.

The v0.29 Gauss/rocket order shipped `rpg_light`, `rpg_standard`, `rpg_heavy`,
`rocket_lance` and `siege_launcher` — invented models. This script replaces them
with 32 real launchers, eight per faction, mapped to the heavy-weapon tiers:

  * tier 1-2 stay on the faction city counter (NPC seed is zeroed above tier 1,
    so tier 2 is player/AI supply like the faction guns);
  * tier 3-8 get one-use blueprints from `add-faction-blueprints.py` afterwards.

Also adds the missing `gauss_magnum` (tier 6, character level 16) whose art was
ordered but whose item was never created.

Idempotent: existing launchers and keys are left alone.
Run: python3 scripts/add-real-launchers.py
"""

import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"

FICTIONAL = {
    "rpg_light",
    "rpg_standard",
    "rpg_heavy",
    "rocket_lance",
    "siege_launcher",
}

# Damage, penetration, magazine, AP and price follow the heavy ladder that the
# fictional launchers used at tiers 4-8; tiers 1-3 are extrapolated down.
TIERS = {
    1: dict(dmg=(24, 36), rng=4, pen=30, charges=1, ap=15, reload=7,
            weight=6.0, dur=90, price=1800, strength=6, rarity="uncommon", rep=5),
    2: dict(dmg=(30, 45), rng=5, pen=40, charges=1, ap=15, reload=7,
            weight=6.5, dur=95, price=2600, strength=7, rarity="uncommon", rep=10),
    3: dict(dmg=(36, 54), rng=5, pen=50, charges=1, ap=15, reload=8,
            weight=7.0, dur=100, price=3400, strength=7, rarity="uncommon", rep=10),
    4: dict(dmg=(40, 60), rng=5, pen=60, charges=1, ap=15, reload=8,
            weight=8.0, dur=105, price=4800, strength=8, rarity="uncommon", rep=20),
    5: dict(dmg=(52, 78), rng=6, pen=68, charges=1, ap=15, reload=8,
            weight=9.0, dur=110, price=6800, strength=9, rarity="rare", rep=35),
    6: dict(dmg=(66, 96), rng=6, pen=78, charges=1, ap=15, reload=9,
            weight=10.0, dur=115, price=12000, strength=10, rarity="rare", rep=50),
    7: dict(dmg=(84, 120), rng=7, pen=85, charges=1, ap=15, reload=9,
            weight=11.0, dur=120, price=26000, strength=11, rarity="epic", rep=65),
    8: dict(dmg=(104, 150), rng=6, pen=90, charges=1, ap=15, reload=10,
            weight=12.0, dur=130, price=46000, strength=12, rarity="epic", rep=80),
}

# (id, RU name, EN name, year, RU role, EN role), tier = index + 1
MODELS = {
    "soviet": [
        ("rpg2", "РПГ-2", "RPG-2", 1949,
         "первый массовый советский ручной гранатомёт",
         "the first mass-produced Soviet rocket launcher"),
        ("rpg7", "РПГ-7", "RPG-7", 1961,
         "самый распространённый гранатомёт в мире",
         "the most widespread rocket launcher in the world"),
        ("rpg18", "РПГ-18 «Муха»", "RPG-18 Mukha", 1972,
         "одноразовая «Муха» для пехоты",
         "a disposable infantry anti-tank tube"),
        ("rpg22", "РПГ-22 «Нетто»", "RPG-22 Netto", 1985,
         "одноразовый гранатомёт с крупной боевой частью",
         "a disposable launcher with a larger warhead"),
        ("rpg26", "РПГ-26 «Аглень»", "RPG-26 Aglen", 1985,
         "лёгкий одноразовый гранатомёт",
         "a light disposable launcher"),
        ("rpg29", "РПГ-29 «Вампир»", "RPG-29 Vampir", 1989,
         "тандемная боевая часть против динамической защиты",
         "a tandem warhead against reactive armour"),
        ("rpg30", "РПГ-30 «Крюк»", "RPG-30 Kryuk", 2012,
         "тандемный выстрел и отвлекающая труба",
         "a tandem round plus a decoy tube"),
        ("rpg32", "РПГ-32 «Хашим»", "RPG-32 Hashim", 2008,
         "многоразовый гранатомёт с быстросменным выстрелом",
         "a reusable launcher with a quick-swap round"),
    ],
    "usa": [
        ("m9a1", "M9A1 «Базука»", "M9A1 Bazooka", 1944,
         "базука Второй мировой",
         "the World War II bazooka"),
        ("m20", "M20 «Супербазука»", "M20 Super Bazooka", 1945,
         "тяжёлая послевоенная базука",
         "the heavy post-war bazooka"),
        ("m72", "M72 LAW", "M72 LAW", 1963,
         "одноразовая труба, ставшая стандартом НАТО",
         "the disposable tube that became a NATO standard"),
        ("m67", "M67", "M67", 1959,
         "безоткатное орудие пехотной поддержки",
         "a recoilless rifle for infantry support"),
        ("m202", "M202 FLASH", "M202 FLASH", 1978,
         "четырёхтрубный зажигательный пуск",
         "a four-tube incendiary launcher"),
        ("smaw", "SMAW Mk 153", "SMAW Mk 153", 1984,
         "штурмовой гранатомёт морской пехоты",
         "the Marine Corps assault launcher"),
        ("javelin", "FGM-148 Javelin", "FGM-148 Javelin", 1996,
         "самонаводящаяся противотанковая ракета",
         "a fire-and-forget anti-tank missile"),
        ("m3maaws", "M3 MAAWS", "M3 MAAWS", 1991,
         "многоразовый гранатомёт с оптикой",
         "a reusable launcher with an optical sight"),
    ],
    "europe": [
        ("cgm1", "Carl Gustaf M1", "Carl Gustaf M1", 1946,
         "первое поколение шведского безоткатного орудия",
         "the first generation of the Swedish recoilless rifle"),
        ("pf44", "Panzerfaust 44 «Lanze»", "Panzerfaust 44 Lanze", 1963,
         "немецкий многоразовый гранатомёт",
         "the German reusable launcher"),
        ("armbrust", "Armbrust", "Armbrust", 1970,
         "компактный одноразовый гранатомёт",
         "a compact disposable launcher"),
        ("lracf1", "LRAC F1", "LRAC F1", 1972,
         "французский гранатомёт с лёгкой трубой",
         "the French lightweight rocket launcher"),
        ("apilas", "APILAS", "APILAS", 1985,
         "тяжёлый одноразовый гранатомёт",
         "a heavy disposable launcher"),
        ("pf3", "Panzerfaust 3", "Panzerfaust 3", 1987,
         "основной немецкий противотанковый гранатомёт",
         "the main German anti-tank launcher"),
        ("eryx", "Eryx", "Eryx", 1991,
         "короткий гранатомёт для города",
         "a short-range launcher for urban fighting"),
        ("nlaw", "NLAW", "NLAW", 2009,
         "противотанковый комплекс с ударным ядром",
         "a shoulder-fired anti-tank missile"),
    ],
    "china": [
        ("type56_rpg", "Type 56", "Type 56", 1956,
         "китайская копия РПГ-2",
         "the Chinese copy of the RPG-2"),
        ("type69_rpg", "Type 69", "Type 69", 1970,
         "китайский РПГ с выстрелом 85 мм",
         "the Chinese RPG with an 85 mm round"),
        ("type65_rr", "Type 65", "Type 65", 1965,
         "безоткатное орудие пехотной поддержки",
         "a recoilless rifle for infantry support"),
        ("pf89", "PF-89", "PF-89", 1989,
         "одноразовый гранатомёт НОРИНКО",
         "a Norinco disposable launcher"),
        ("pf98", "PF-98", "PF-98", 1998,
         "многоразовый гранатомёт с крупной боевой частью",
         "a reusable launcher with a heavy warhead"),
        ("hj73", "HJ-73", "HJ-73", 1979,
         "первый китайский ПТРК",
         "the first Chinese anti-tank missile"),
        ("hj8", "HJ-8", "HJ-8", 1984,
         "противотанковая ракета с полуавтоматическим наведением",
         "a semi-automatic command anti-tank missile"),
        ("hj12", "HJ-12", "HJ-12", 2021,
         "современный ПТРК с тандемной боевой частью",
         "a modern fire-and-forget anti-tank missile"),
    ],
}

SHOP_BY_FACTION = {
    "soviet": ["zarya_shop", "soviet_base_shop"],
    "usa": ["pepel_shop"],
    "europe": ["rusty_key_shop"],
    "china": ["caravan_shop"],
}


def load(name):
    with (DATA / name).open(encoding="utf-8") as handle:
        return json.load(handle)


def save(name, payload):
    with (DATA / name).open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")


def main():
    items_file = load("items.json")
    recipes_file = load("recipes.json")
    shops_file = load("shops.json")
    training_file = load("training.json")
    ru = load("i18n/ru.json")
    en = load("i18n/en.json")

    # 1. Drop the five invented launchers and everything that pointed at them.
    items_file["items"] = [i for i in items_file["items"] if i["id"] not in FICTIONAL]
    recipes_file["recipes"] = [
        r for r in recipes_file["recipes"]
        if r["output"]["itemId"] not in FICTIONAL and r["id"] not in {f"craft_{x}" for x in FICTIONAL}
    ]
    for shop in shops_file["shops"]:
        shop["stock"] = [row for row in shop["stock"] if row["itemId"] not in FICTIONAL]
    for lang in (ru, en):
        for item_id in FICTIONAL:
            for key in (
                f"item.{item_id}.name", f"item.{item_id}.desc",
                f"item.recipe_{item_id}.name", f"item.recipe_{item_id}.desc",
                f"recipe.craft_{item_id}.name", f"recipe.craft_{item_id}.desc",
            ):
                lang.pop(key, None)

    items = {item["id"]: item for item in items_file["items"]}
    shops = {shop["id"]: shop for shop in shops_file["shops"]}
    added = 0
    keys = 0

    for faction, models in MODELS.items():
        for tier, (item_id, name_ru, name_en, year, role_ru, role_en) in enumerate(models, start=1):
            stats = TIERS[tier]
            item = {
                "id": item_id,
                "type": "weapon",
                "slot": "weapon",
                "weaponCategory": "heavy",
                "handsRequired": 2,
                "nameKey": f"item.{item_id}.name",
                "descriptionKey": f"item.{item_id}.desc",
                "icon": "🚀",
                "iconImage": f"/assets/icons/equipment/{item_id}.png",
                "price": stats["price"],
                "weight": stats["weight"],
                "level": tier,
                "damage": {"min": stats["dmg"][0], "max": stats["dmg"][1]},
                "range": stats["rng"],
                "spread": 45,
                "sniper": False,
                "apCost": stats["ap"],
                "reloadAp": stats["reload"],
                "pen": stats["pen"],
                "charges": stats["charges"],
                "ammoType": "rocket",
                "burst": 1,
                "requirements": {"level": [6, 8, 10, 12, 14, 16, 19, 22][tier - 1],
                                  "str": stats["strength"]},
                "rarity": stats["rarity"],
                "durability": stats["dur"],
                "tags": ["firearm", "heavy", "rocket", "launcher", f"faction:{faction}"],
                "factionRep": stats["rep"],
            }
            if item_id not in items:
                items_file["items"].append(item)
                items[item_id] = item
                added += 1
            else:
                # Keep an existing row in sync with the ladder without touching
                # hand-tuned fields that are not part of this script's contract.
                items[item_id]["charges"] = 1
                items[item_id]["burst"] = 1
                items[item_id]["ammoType"] = "rocket"

            pairs = {
                f"item.{item_id}.name": (name_ru, name_en),
                f"item.{item_id}.desc": (
                    f"{name_ru}, {year}. Реальный образец: {role_ru}.",
                    f"{name_en}, {year}. Real model: {role_en}.",
                ),
            }
            for key, (value_ru, value_en) in pairs.items():
                if key not in ru:
                    ru[key] = value_ru
                    keys += 1
                if key not in en:
                    en[key] = value_en
                    keys += 1

            if tier <= 2:
                for shop_id in SHOP_BY_FACTION[faction]:
                    shop = shops.get(shop_id)
                    if not shop:
                        continue
                    if not any(row["itemId"] == item_id for row in shop["stock"]):
                        shop["stock"].append({"itemId": item_id, "baseQty": 1})

    # 2. Gauss magnum: the fifth Gauss model the old art order listed but the
    #    data never got. Tier 6 / character level 16, between marksman and
    #    annihilator.
    if "gauss_magnum" not in items:
        items_file["items"].append({
            "id": "gauss_magnum",
            "type": "weapon",
            "slot": "weapon",
            "weaponCategory": "sniper",
            "handsRequired": 2,
            "nameKey": "item.gauss_magnum.name",
            "descriptionKey": "item.gauss_magnum.desc",
            "icon": "🔭",
            "iconImage": "/assets/icons/equipment/gauss_magnum.png",
            "price": 16000,
            "weight": 10,
            "level": 6,
            "damage": {"min": 92, "max": 132},
            "range": 11,
            "spread": 65,
            "sniper": True,
            "apCost": 16,
            "reloadAp": 7,
            "pen": 64,
            "charges": 5,
            "ammoType": "heavy",
            "burst": 1,
            "requirements": {"level": 16, "str": 9, "per": 8},
            "rarity": "epic",
            "durability": 135,
            "tags": ["firearm", "gauss", "heavy"],
            "factionRep": 0,
        })
        added += 1
    for key, (value_ru, value_en) in {
        "item.gauss_magnum.name": ("Гаусс-винтовка «Магнум»", "Gauss Magnum"),
        "item.gauss_magnum.desc": (
            "Гаусс-винтовка с усиленным рельсом и тормозом. Промежуточное звено между «Марксманом» и «Аннигилятором».",
            "A Gauss rifle with a reinforced rail and muzzle brake. The step between the Marksman and the Annihilator.",
        ),
    }.items():
        if key not in ru:
            ru[key] = value_ru
            keys += 1
        if key not in en:
            en[key] = value_en
            keys += 1
    rust = shops.get("rusty_key_shop")
    if rust and not any(row["itemId"] == "gauss_magnum" for row in rust["stock"]):
        rust["stock"].append({"itemId": "gauss_magnum", "baseQty": 1})

    # Gauss magnum is tier 6, so the NPC counter zeroes it (v0.31). Teach a
    # workshop recipe so a solo save can still reach the model.
    magnum_recipe = "craft_gauss_magnum"
    if magnum_recipe not in {recipe["id"] for recipe in recipes_file["recipes"]}:
        recipes_file["recipes"].append({
            "id": magnum_recipe,
            "nameKey": f"recipe.{magnum_recipe}.name",
            "descriptionKey": f"recipe.{magnum_recipe}.desc",
            "requirements": {"level": 16},
            "inputs": [
                {"itemId": "rare_crystal", "qty": 2},
                {"itemId": "electronics", "qty": 4},
                {"itemId": "polymer", "qty": 3},
                {"itemId": "scrap_metal", "qty": 1},
            ],
            "output": {"itemId": "gauss_magnum", "qty": 1},
            "craftTime": 60,
        })
    if magnum_recipe not in {offer["recipeId"] for offer in training_file["offers"]}:
        training_file["offers"].append({"recipeId": magnum_recipe, "price": 2000})
    for key, (value_ru, value_en) in {
        f"recipe.{magnum_recipe}.name": ("Сборка: гаусс-винтовка «Магнум»", "Assembly: Gauss Magnum"),
        f"recipe.{magnum_recipe}.desc": (
            "Мастерская учит собирать усиленную гаусс-винтовку.",
            "The workshop teaches how to build the reinforced Gauss rifle.",
        ),
    }.items():
        if key not in ru:
            ru[key] = value_ru
            keys += 1
        if key not in en:
            en[key] = value_en
            keys += 1

    # 3. Tier-2 launchers have no NPC stock (v0.31 zeroes tier > 1), so teach
    #    their recipe in the workshop catalog. Tier 3+ uses front-token scrolls.
    training_ids = {offer["recipeId"] for offer in training_file["offers"]}
    material_value = {"rare_crystal": 500, "electronics": 60, "polymer": 12, "scrap_metal": 8}
    for faction, models in MODELS.items():
        item_id = models[1][0]  # tier 2
        item = items[item_id]
        recipe_id = f"craft_{item_id}"
        if recipe_id not in {recipe["id"] for recipe in recipes_file["recipes"]}:
            budget = int(item["price"] * 0.08) + 1
            inputs = []
            remaining = budget
            crystals = min(8, remaining // material_value["rare_crystal"])
            if crystals:
                inputs.append({"itemId": "rare_crystal", "qty": crystals})
                remaining -= crystals * material_value["rare_crystal"]
            electronics = min(12, remaining // material_value["electronics"])
            if electronics:
                inputs.append({"itemId": "electronics", "qty": electronics})
                remaining -= electronics * material_value["electronics"]
            polymer = min(20, remaining // material_value["polymer"])
            if polymer:
                inputs.append({"itemId": "polymer", "qty": polymer})
                remaining -= polymer * material_value["polymer"]
            scrap = max(2, -(-remaining // material_value["scrap_metal"]))
            inputs.append({"itemId": "scrap_metal", "qty": min(60, scrap)})
            recipes_file["recipes"].append({
                "id": recipe_id,
                "nameKey": f"recipe.{recipe_id}.name",
                "descriptionKey": f"recipe.{recipe_id}.desc",
                "requirements": {"level": item["requirements"]["level"]},
                "inputs": inputs,
                "output": {"itemId": item_id, "qty": 1},
                "craftTime": 60,
            })
        if recipe_id not in training_ids:
            training_file["offers"].append({"recipeId": recipe_id, "price": 400})
            training_ids.add(recipe_id)
        name_ru = ru.get(f"item.{item_id}.name", item_id)
        name_en = en.get(f"item.{item_id}.name", item_id)
        for key, (value_ru, value_en) in {
            f"recipe.{recipe_id}.name": (f"Сборка: {name_ru}", f"Assembly: {name_en}"),
            f"recipe.{recipe_id}.desc": (
                f"Мастерская учит собирать {name_ru} из подручных материалов.",
                f"The workshop teaches how to build the {name_en} from scrap.",
            ),
        }.items():
            if key not in ru:
                ru[key] = value_ru
                keys += 1
            if key not in en:
                en[key] = value_en
                keys += 1

    items_file["version"] = "3.3"
    save("items.json", items_file)
    save("recipes.json", recipes_file)
    save("shops.json", shops_file)
    save("training.json", training_file)
    save("i18n/ru.json", ru)
    save("i18n/en.json", en)
    print("items added:", added, "i18n keys:", keys)


if __name__ == "__main__":
    main()
