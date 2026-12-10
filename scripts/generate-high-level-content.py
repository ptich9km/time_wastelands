#!/usr/bin/env python3
"""Generate v0.12 high-level content.

The source for names is the TZ client `design.xml` (the archive in import/).
Stats are normalised to our schema instead of copying TZ's protect vectors.
Existing paid icons are reused by cloning a template item of the same class or
weapon category. The script is idempotent: it replaces previously generated
ids/keys instead of appending duplicates.

Pipeline for a full regeneration:
    python3 scripts/generate-high-level-content.py
    python3 scripts/retier-equipment.py
    python3 scripts/normalize-variant-armor.py
The last step rescales the variants from the old 9-21 armour curve to the
current tier curve (tier 8 template scaled by former level was up to 3.34x).
"""
from __future__ import annotations

import json
import re
import shutil
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CLIENT = ROOT / "client"
ZIP = ROOT / "import" / "TimeZero-Resurrection-Windows-20260814-building-refresh.zip"
DESIGN = ROOT / "import" / "temp" / "design.xml"


def read_json(name: str):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def write_json(name: str, value) -> None:
    (DATA / name).write_text(
        json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def design_text() -> str:
    if DESIGN.exists():
        return DESIGN.read_text(encoding="utf-8", errors="replace")
    with zipfile.ZipFile(ZIP) as z:
        return z.read("design.xml").decode("utf-8", "replace")


def design_rows():
    text = design_text()
    rows = re.findall(r"<O\b([^>]*)/?>", text)
    result = []
    for row in rows:
        def get(key: str):
            m = re.search(r"\b" + key + r'="([^"]*)"', row)
            return m.group(1) if m else None

        result.append(
            {
                "name": (get("txt") or "").replace("&amp;", "&"),
                "type": get("type") or "",
                "level": get("lvl"),
                "damage": get("damage") or "",
            }
        )
    return result


# --- high-level armor sets -------------------------------------------------
# level, id suffix, class, Russian name, English name
ARMOR_SETS = [
    (9, "sense", "light", "Чутьё", "Sense"),
    (9, "striker", "medium", "Штурмовик", "Striker"),
    (9, "warden", "heavy", "Страж", "Warden"),
    (10, "insight", "light", "Прозрение", "Insight"),
    (10, "vandal", "medium", "Вандал", "Vandal"),
    (10, "power", "heavy", "Мощь", "Power"),
    (11, "mindforce", "light", "Сила разума", "Mindforce"),
    (11, "energy", "medium", "Энергия", "Energy"),
    (11, "rockhead", "heavy", "Крепкоголов", "RockHead"),
    (12, "flash", "light", "Вспышка", "Flash"),
    (12, "desert", "medium", "Пустыня", "Desert"),
    (12, "fearless", "heavy", "Бесстрашный", "Fearless"),
    (13, "hypnotic", "light", "Гипнотик", "Hypnotic"),
    (13, "beastmaster", "medium", "Повелитель зверей", "Beastmaster"),
    (13, "firestarter", "heavy", "Поджигатель", "FireStarter"),
    (14, "lancer", "light", "Улан", "Lancer"),
    (14, "ultimate", "medium", "Абсолют", "Ultimate"),
    (14, "anarchist", "heavy", "Анархист", "Anarchist"),
    (15, "mercurial", "light", "Меркурий", "Mercurial"),
    (15, "fireguard", "medium", "Огнестраж", "FireGuard"),
    (15, "nirvana", "heavy", "Нирвана", "Nirvana"),
    (16, "ghost", "light", "Призрак", "Ghost"),
    (16, "destroyer", "medium", "Разрушитель", "Destroyer"),
    (16, "sentinel", "heavy", "Часовой", "Sentinel"),
    (17, "reanimator", "light", "Реаниматор", "Reanimator"),
    (17, "volcano", "medium", "Вулкан", "Volcano"),
    (17, "steelknight", "heavy", "Стальной рыцарь", "SteelKnight"),
    (18, "templar", "light", "Тамплиер", "Templar"),
    (18, "overlord", "medium", "Владыка", "Overlord"),
    (18, "doomsday", "heavy", "Судный день", "Doomsday"),
    (19, "invader", "light", "Захватчик", "Invader"),
    (19, "gladiator", "medium", "Гладиатор", "Gladiator"),
    (19, "chrome", "heavy", "Хром", "Chrome"),
    (20, "supremo", "light", "Супремо", "Supremo"),
    (20, "titan", "medium", "Титан", "Titan"),
    (20, "executor", "heavy", "Палач", "Executor"),
    (21, "hunter", "light", "Охотник", "Hunter"),
    (21, "explorer", "medium", "Исследователь", "Explorer"),
    (21, "agony", "heavy", "Агония", "Agony"),
]

SLOT_ORDER = ["head", "torso", "jacket", "legs", "boots"]
SLOT_RU = {
    "head": "Шлем",
    "torso": "Бронежилет",
    "jacket": "Плащ",
    "legs": "Штаны",
    "boots": "Ботинки",
}
SLOT_EN = {
    "head": "Helm",
    "torso": "Vest",
    "jacket": "Cloak",
    "legs": "Trousers",
    "boots": "Boots",
}
CLASS_TEMPLATE = {"light": "phantom", "medium": "prototype", "heavy": "colossus"}
CLASS_SCALE = {"light": 0.14, "medium": 0.16, "heavy": 0.18}
CLASS_STAT = {"light": "agi", "medium": "end", "heavy": "str"}

# --- high-level mobs -------------------------------------------------------
# id, level, ai, tags, sprite, ru, en, elite, boss
MOBS = [
    ("bandit_veteran", 9, "brute", ["human", "bandit", "elite_candidate"], "bandit_brute", "Ветеран банды", "Bandit Veteran", True, False),
    ("bandit_marksman", 10, "skirmisher", ["human", "bandit", "ranged"], "bandit_shooter", "Бандит-снайпер", "Bandit Marksman", False, False),
    ("spore_horror", 9, "aggressive", ["spore", "undead"], "rot_walker", "Споровый ужас", "Spore Horror", False, False),
    ("dire_wolf", 9, "pack", ["animal", "spore"], "spore_wolf", "Лютоволк", "Dire Wolf", False, False),
    ("robot_guardian", 10, "brute", ["robot", "construct"], "robot_integral", "Робот-страж", "Robot Guardian", False, False),
    ("spore_reaper", 12, "aggressive", ["spore", "humanoid", "elite_candidate"], "spore_priest", "Споровый жнец", "Spore Reaper", True, False),
    ("mutant_wolf", 12, "pack", ["animal", "spore"], "plague_hound", "Мутировавший волк", "Mutant Wolf", False, False),
    ("bandit_warlord", 14, "brute", ["human", "bandit", "elite_candidate", "boss_candidate"], "bandit_leader", "Бандитский вождь", "Bandit Warlord", True, True),
    ("robot_war_machine", 14, "brute", ["robot", "construct", "elite_candidate"], "robot_integral", "Боевая машина", "Robot War Machine", True, False),
    ("bear_alpha", 15, "brute", ["animal", "bear", "elite_candidate"], "mutated_bear", "Медведь-альфа", "Alpha Bear", True, False),
    ("spore_colossus", 16, "brute", ["spore", "mutant", "elite_candidate"], "spore_brute", "Споровый колосс", "Spore Colossus", True, False),
    ("bandit_overlord", 18, "skirmisher", ["human", "bandit", "boss_candidate"], "bandit_leader", "Бандитский владыка", "Bandit Overlord", False, True),
    ("robot_titan", 18, "brute", ["robot", "construct", "boss_candidate"], "robot_integral", "Робот-титан", "Robot Titan", False, True),
    ("dire_alpha", 19, "pack", ["animal", "spore", "elite_candidate"], "spore_wolf", "Вожак лютоволков", "Dire Alpha", True, False),
    ("spore_leviathan", 20, "brute", ["spore", "mutant", "boss_candidate"], "spore_titan", "Споровый левиафан", "Spore Leviathan", False, True),
    ("bandit_apex", 22, "brute", ["human", "bandit", "boss_candidate"], "bandit_leader", "Бандит-апекс", "Bandit Apex", False, True),
    ("robot_annihilator", 22, "skirmisher", ["robot", "construct", "boss_candidate"], "robot_integral", "Робот-аннигилятор", "Robot Annihilator", False, True),
    ("spore_god", 25, "brute", ["spore", "mutant", "boss_candidate"], "spore_titan", "Споровый бог", "Spore God", False, True),
]

# --- high-level locations --------------------------------------------------
LOCATIONS = [
    {
        "id": "dead_facility",
        "ru": "Мёртвый комплекс",
        "en": "Dead Facility",
        "type": "ruins",
        "coords": (120, 100),
        "levelRange": (9, 14),
        "danger": 70,
        "radiation": {"min": 2, "max": 4},
        "gateway": "institute_9",
        "spawn": ["bandit_veteran", "spore_horror", "dire_wolf", "robot_guardian"],
    },
    {
        "id": "obsidian_quarry",
        "ru": "Обсидиановый карьер",
        "en": "Obsidian Quarry",
        "type": "waste",
        "coords": (135, 120),
        "levelRange": (12, 17),
        "danger": 80,
        "radiation": {"min": 3, "max": 5},
        "gateway": "dead_facility",
        "spawn": ["spore_reaper", "mutant_wolf", "bandit_warlord", "robot_war_machine"],
    },
    {
        "id": "sunken_city",
        "ru": "Затонувший город",
        "en": "Sunken City",
        "type": "ruins",
        "coords": (150, 140),
        "levelRange": (15, 20),
        "danger": 90,
        "radiation": {"min": 3, "max": 6},
        "gateway": "obsidian_quarry",
        "spawn": ["bear_alpha", "spore_colossus", "bandit_overlord", "robot_titan"],
    },
    {
        "id": "hell_gate",
        "ru": "Врата ада",
        "en": "Hell Gate",
        "type": "ruins",
        "coords": (165, 160),
        "levelRange": (19, 25),
        "danger": 100,
        "radiation": {"min": 4, "max": 8},
        "gateway": "sunken_city",
        "spawn": ["spore_leviathan", "dire_alpha", "bandit_apex", "robot_annihilator", "spore_god"],
    },
]

NEW_PERKS = [
    ("veteran_toughness", "survival", 4, 12, ["tough_skin"], [{"type": "max_hp_flat", "value": 30}],
     "Ветеранская закалка", "Veteran Toughness", "+30 к максимальному HP."),
    ("killer_instinct", "combat", 4, 15, ["sharp_eye"], [{"type": "crit_chance_flat", "value": 5}],
     "Инстинкт убийцы", "Killer Instinct", "+5% к шансу критического попадания."),
    ("battle_focus", "combat", 4, 18, ["quick_hands"], [{"type": "ap_flat", "value": 3}],
     "Боевой фокус", "Battle Focus", "+3 к максимуму AP."),
    ("wasteland_legend", "survival", 4, 21, ["survivor"], [{"type": "hit_bonus_flat", "value": 10}],
     "Легенда пустоши", "Wasteland Legend", "+10 к шансу попадания."),
]


def slug(text: str) -> str:
    value = re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")
    return value or "item"


def first_damage(value: str) -> int:
    match = re.search(r"([A-Z]?)(\d+)-(\d+)", value)
    if not match:
        return 10
    return max(1, int(match.group(2)))


def weapon_category(type_code: str) -> str:
    if type_code.startswith("1"):
        return "melee"
    if type_code.startswith("2"):
        return "light"
    if type_code.startswith("5"):
        return "heavy"
    if type_code in {"4.22", "4.66", "3.6211"}:
        return "energy"
    if type_code in {"4.55", "3.55"}:
        return "sniper"
    if type_code in {"3.62", "3.611"}:
        return "heavy"
    return "medium"


def pick_weapons(rows):
    out = []
    for level in range(9, 22):
        candidates = []
        seen_cat = set()
        for row in rows:
            if row["level"] != str(level):
                continue
            name = row["name"]
            if not name or "Elite" in name:
                continue
            type_code = row["type"]
            if not re.match(r"^[1-5]\.", type_code):
                continue
            cat = weapon_category(type_code)
            if cat in seen_cat:
                continue
            seen_cat.add(cat)
            candidates.append((cat, name, row["damage"]))
            if len(candidates) >= 3:
                break
        # Some levels only have one or two military types; fill from any type.
        if len(candidates) < 3:
            for row in rows:
                if row["level"] != str(level) or not row["name"] or "Elite" in row["name"]:
                    continue
                type_code = row["type"]
                if not re.match(r"^[1-5]\.", type_code):
                    continue
                cat = weapon_category(type_code)
                if any(c[1] == row["name"] for c in candidates):
                    continue
                candidates.append((cat, row["name"], row["damage"]))
                if len(candidates) >= 3:
                    break
        for cat, name, damage in candidates[:3]:
            out.append((level, cat, name, first_damage(damage)))
    return out


def main() -> None:
    items_file = read_json("items.json")
    armor_file = read_json("armor-sets.json")
    shops_file = read_json("shops.json")
    mobs_file = read_json("mobs.json")
    world_file = read_json("world.json")
    perks_file = read_json("perks.json")
    ru = json.loads((DATA / "i18n" / "ru.json").read_text(encoding="utf-8"))
    en = json.loads((DATA / "i18n" / "en.json").read_text(encoding="utf-8"))

    items = {item["id"]: item for item in items_file["items"]}
    sets = {entry["id"]: entry for entry in armor_file["sets"]}
    mobs = {mob["id"]: mob for mob in mobs_file["mobs"]}
    locations = {loc["id"]: loc for loc in world_file["locations"]}

    # Remove previously generated content so the script is idempotent.
    def generated(item_id: str) -> bool:
        return item_id.startswith("tz_l")

    items_file["items"] = [item for item in items_file["items"] if not generated(item["id"])]
    armor_file["sets"] = [s for s in armor_file["sets"] if not str(s["id"]).startswith("tz_l")]
    mobs_file["mobs"] = [m for m in mobs_file["mobs"] if m["id"] not in {x[0] for x in MOBS}]
    world_file["locations"] = [l for l in world_file["locations"] if l["id"] not in {x["id"] for x in LOCATIONS}]
    perks_file["perks"] = [p for p in perks_file["perks"] if p["id"] not in {x[0] for x in NEW_PERKS}]
    for shop in shops_file["shops"]:
        shop["stock"] = [s for s in shop["stock"] if not s["itemId"].startswith("tz_l")]

    # Rebuild maps after cleanup.
    items = {item["id"]: item for item in items_file["items"]}
    sets = {entry["id"]: entry for entry in armor_file["sets"]}
    mobs = {mob["id"]: mob for mob in mobs_file["mobs"]}
    locations = {loc["id"]: loc for loc in world_file["locations"]}

    # --- armor sets ---
    templates = {
        cls: [items[i] for i in sets[set_id]["items"]]
        for cls, set_id in CLASS_TEMPLATE.items()
    }
    new_item_ids = []
    for level, suffix, weight_class, ru_name, en_name in ARMOR_SETS:
        set_id = f"tz_l{level}_{suffix}"
        template_items = templates[weight_class]
        set_items = []
        scale = 1 + (level - 8) * CLASS_SCALE[weight_class]
        for slot, template in zip(SLOT_ORDER, template_items):
            item_id = f"{set_id}_{slot}"
            base = dict(template)
            base["id"] = item_id
            base["nameKey"] = f"item.{item_id}.name"
            base["descriptionKey"] = f"item.{item_id}.desc"
            base["level"] = level
            base["price"] = round(template["price"] * (level / 8) ** 1.8)
            base["weight"] = round(template["weight"] * (1 + 0.03 * (level - 8)), 1)
            base["durability"] = round(template["durability"] * (level / 8))
            base["armor"] = {zone: round(value * scale) for zone, value in template["armor"].items()}
            base["requirements"] = {"level": level}
            if weight_class == "heavy":
                base["requirements"]["str"] = 8 + (level - 8)
            elif weight_class == "light":
                base["requirements"]["agi"] = 8 + (level - 8)
            else:
                base["requirements"]["end"] = 8 + (level - 8)
            base["rarity"] = "epic" if level >= 15 else "rare"
            base["tags"] = ["set", set_id, weight_class]
            base["setId"] = set_id
            source_icon = base.get("iconImage")
            if source_icon:
                target_icon = f"/assets/icons/equipment/{item_id}.png"
                src = CLIENT / source_icon.lstrip("/")
                dst = CLIENT / target_icon.lstrip("/")
                if src.exists():
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(src, dst)
                    base["iconImage"] = target_icon
            items_file["items"].append(base)
            items[item_id] = base
            new_item_ids.append(item_id)
            set_items.append(item_id)
            ru[f"item.{item_id}.name"] = f"{SLOT_RU[slot]} «{ru_name}»"
            en[f"item.{item_id}.name"] = f"{en_name} {SLOT_EN[slot]}"
            ru[f"item.{item_id}.desc"] = f"Высокоуровневый элемент комплекта «{ru_name}» ({level} ур.)."
            en[f"item.{item_id}.desc"] = f"High-level {en_name} set piece (level {level})."
        armor_file["sets"].append(
            {
                "id": set_id,
                "nameKey": f"armor_set.{set_id}.name",
                "level": level,
                "weightClass": weight_class,
                "stat": CLASS_STAT[weight_class],
                "items": set_items,
            }
        )
        sets[set_id] = armor_file["sets"][-1]
        ru[f"armor_set.{set_id}.name"] = f"Комплект «{ru_name}»"
        en[f"armor_set.{set_id}.name"] = f"{en_name} Set"

    # --- weapons ---
    weapon_templates = {}
    for category in ("melee", "light", "medium", "heavy", "sniper", "energy"):
        candidates = [
            item for item in items_file["items"]
            if item.get("type") == "weapon" and item.get("weaponCategory") == category
        ]
        if candidates:
            weapon_templates[category] = max(candidates, key=lambda item: item.get("level", 1))
    selected = pick_weapons(design_rows())
    for level, category, name, damage in selected:
        item_id = f"tz_l{level}_{slug(name)}"
        if item_id in items or item_id in new_item_ids:
            item_id = f"{item_id}_{level}"
        template = weapon_templates.get(category)
        if template is None:
            continue
        base = dict(template)
        base["id"] = item_id
        base["nameKey"] = f"item.{item_id}.name"
        base["descriptionKey"] = f"item.{item_id}.desc"
        base["level"] = level
        base["price"] = 500 + level * level * 120
        base["weight"] = round(max(0.5, min(12.0, damage / 12)), 1)
        base["durability"] = 100 + level * 10
        damage = max(damage, round(10 + level * 3))
        base["damage"] = {"min": max(1, round(damage * 0.8)), "max": damage}
        base["pen"] = min(100, 15 + level * 2 + (10 if category == "sniper" else 0))
        base["requirements"] = {"level": level, "str": max(1, 6 + level // 3)}
        base["rarity"] = "epic" if level >= 15 else "rare"
        base["tags"] = ["tz", "high_level"]
        base["factionRep"] = 0
        source_icon = base.get("iconImage")
        if source_icon:
            target_icon = f"/assets/icons/equipment/{item_id}.png"
            src = CLIENT / source_icon.lstrip("/")
            dst = CLIENT / target_icon.lstrip("/")
            if src.exists():
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(src, dst)
                base["iconImage"] = target_icon
        if category == "melee":
            base["weaponCategory"] = "melee"
            base["range"] = 1
            base["spread"] = 100
            base["apCost"] = 5
            base["reloadAp"] = 1
            base.pop("charges", None)
            base.pop("ammoType", None)
            base.pop("burst", None)
            base.pop("sniper", None)
        else:
            base["weaponCategory"] = category
            base["range"] = {"light": 3, "medium": 5, "heavy": 6, "sniper": 8, "energy": 5}[category]
            base["spread"] = {"light": 70, "medium": 60, "heavy": 45, "sniper": 30, "energy": 55}[category]
            base["apCost"] = {"light": 5, "medium": 6, "heavy": 7, "sniper": 7, "energy": 6}[category]
            base["reloadAp"] = 2
            base["charges"] = {"light": 12, "medium": 30, "heavy": 100, "sniper": 5, "energy": 8}[category]
            base["ammoType"] = "energy" if category == "energy" else "heavy" if category in ("heavy", "sniper") else "medium" if category == "medium" else "light"
            base["burst"] = {"light": 1, "medium": 2, "heavy": 3, "sniper": 1, "energy": 2}[category]
            base["sniper"] = category == "sniper"
        items_file["items"].append(base)
        items[item_id] = base
        new_item_ids.append(item_id)
        ru[f"item.{item_id}.name"] = name
        en[f"item.{item_id}.name"] = name
        ru[f"item.{item_id}.desc"] = f"Оружие TZ, уровень {level}. Урон {base['damage']['min']}–{damage}."
        en[f"item.{item_id}.desc"] = f"TZ weapon, level {level}. Damage {base['damage']['min']}–{damage}."

    # --- shop pool: hide from base stock, expose through the 4h offers ---
    for shop in shops_file["shops"]:
        existing = {entry["itemId"] for entry in shop["stock"]}
        for item_id in new_item_ids:
            if item_id not in existing:
                shop["stock"].append({"itemId": item_id, "baseQty": 0})

    # --- mobs ---
    for mob_id, level, ai, tags, sprite, ru_name, en_name, elite, boss in MOBS:
        hp = 180 + (level - 8) * 70 + max(0, level - 15) * 60
        attack_min = 20 + (level - 8) * 4
        attack_max = 30 + (level - 8) * 6
        stat = min(80, 10 + level)
        mob = {
            "id": mob_id,
            "nameKey": f"mob.{mob_id}.name",
            "descriptionKey": f"mob.{mob_id}.desc",
            "spriteId": sprite,
            "level": level,
            "hp": hp,
            "stats": {
                "str": stat,
                "agi": max(1, stat - 2),
                "int": max(1, stat - 4),
                "end": stat,
                "per": max(1, stat - 1),
                "intel": max(1, stat - 5),
            },
            "attack": {
                "min": attack_min,
                "max": attack_max,
                "pen": min(100, 15 + level * 2),
                "range": 1 if ai in ("brute", "pack", "aggressive") else 3,
            },
            "ai": ai,
            "abilities": [],
            "moveAp": 4,
            "attackAp": 8,
            "xp": 0,
            "loot": {
                "guaranteed": [
                    {"itemId": "army_tag", "weight": 1, "qty": [level, level * 2]},
                ],
                "rare": [
                    {"itemId": "rare_crystal", "weight": 12, "qty": [1, 1]},
                    {"itemId": "ammo_heavy", "weight": 25, "qty": [1, 2]},
                    {"itemId": "stimpack", "weight": 20, "qty": [1, 2]},
                ],
            },
            "spawnLevelRange": [max(1, level - 1), level + 1],
            "tags": tags,
        }
        if elite or boss:
            mob["elite"] = {"hpMult": 1.5 if not boss else 2.0, "dmgMult": 1.3 if not boss else 1.6, "xpMult": 2 if not boss else 3, "rareChanceBonus": 0.15}
        if boss:
            mob["tags"] = list(dict.fromkeys([*tags, "boss_candidate"]))
        for suffix in ("", "_golden", "_elite"):
            src = CLIENT / "assets" / "mobs" / f"{sprite}{suffix}.png"
            if suffix and not src.exists():
                src = CLIENT / "assets" / "mobs" / f"{sprite}.png"
            dst = CLIENT / "assets" / "mobs" / f"{mob_id}{suffix}.png"
            if src.exists():
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(src, dst)
        mobs_file["mobs"].append(mob)
        mobs[mob_id] = mob
        ru[f"mob.{mob_id}.name"] = ru_name
        en[f"mob.{mob_id}.name"] = en_name
        ru[f"mob.{mob_id}.desc"] = f"Высокоуровневый противник TZ, {level} уровень."
        en[f"mob.{mob_id}.desc"] = f"High-level TZ enemy, level {level}."

    # --- locations ---
    for spec in LOCATIONS:
        loc_id = spec["id"]
        spawn = []
        weights = [50, 30, 15, 10, 5]
        for index, mob_id in enumerate(spec["spawn"]):
            spawn.append({"mobId": mob_id, "weight": weights[index] if index < len(weights) else 5})
        loc = {
            "id": loc_id,
            "type": spec["type"],
            "nameKey": f"location.{loc_id}.name",
            "descriptionKey": f"location.{loc_id}.desc",
            "ambientKeys": [f"location.{loc_id}.ambient.1", f"location.{loc_id}.ambient.2"],
            "coords": {"x": spec["coords"][0], "y": spec["coords"][1]},
            "dangerLevel": spec["danger"],
            "levelRange": list(spec["levelRange"]),
            "connections": [{"to": spec["gateway"], "type": "road"}],
            "spawnTable": spawn,
            "cover": True,
            "radiation": spec["radiation"],
            "art": {
                "sky": ["#201a16", "#0b0908"],
                "ground": "#1a1410",
                "silhouettes": [
                    {"type": "tower", "x": 0.2, "y": 0.6, "scale": 1.4, "color": "#000000"},
                    {"type": "factory", "x": 0.8, "y": 0.55, "scale": 1.0, "color": "#000000"},
                ],
            },
        }
        world_file["locations"].append(loc)
        locations[loc_id] = loc
        gateway = locations[spec["gateway"]]
        if not any(c["to"] == loc_id for c in gateway["connections"]):
            gateway["connections"].append({"to": loc_id, "type": "road"})
        ru[f"location.{loc_id}.name"] = spec["ru"]
        en[f"location.{loc_id}.name"] = spec["en"]
        ru[f"location.{loc_id}.desc"] = f"Высокоуровневая зона {spec['levelRange'][0]}–{spec['levelRange'][1]} уровня. Опасность {spec['danger']}."
        en[f"location.{loc_id}.desc"] = f"High-level zone, levels {spec['levelRange'][0]}–{spec['levelRange'][1]}. Danger {spec['danger']}."
        ru[f"location.{loc_id}.ambient.1"] = "Ветер несёт пыль, гарь и запах старой крови."
        en[f"location.{loc_id}.ambient.1"] = "The wind carries dust, soot and the smell of old blood."
        ru[f"location.{loc_id}.ambient.2"] = "Здесь заканчиваются обычные дороги."
        en[f"location.{loc_id}.ambient.2"] = "Normal roads end here."

    # --- perks ---
    for perk_id, branch, tier, level, previous, effects, ru_name, en_name, desc in NEW_PERKS:
        perk = {
            "id": perk_id,
            "nameKey": f"perk.{perk_id}.name",
            "descriptionKey": f"perk.{perk_id}.desc",
            "branch": branch,
            "tier": tier,
            "requirements": {"level": level, "previousPerks": previous},
            "effects": effects,
        }
        perks_file["perks"].append(perk)
        ru[f"perk.{perk_id}.name"] = ru_name
        en[f"perk.{perk_id}.name"] = en_name
        ru[f"perk.{perk_id}.desc"] = desc
        en[f"perk.{perk_id}.desc"] = desc

    # --- UI strings ---
    ru["ui.stat.cap"] = "Максимум 50"
    en["ui.stat.cap"] = "Maximum 50"

    items_file["version"] = "3.0"
    armor_file["version"] = "3.0"
    mobs_file["version"] = "3.0"
    world_file["version"] = "1.5"
    perks_file["version"] = "1.5"

    write_json("items.json", items_file)
    write_json("armor-sets.json", armor_file)
    write_json("shops.json", shops_file)
    write_json("mobs.json", mobs_file)
    write_json("world.json", world_file)
    write_json("perks.json", perks_file)
    (DATA / "i18n" / "ru.json").write_text(
        json.dumps(ru, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )
    (DATA / "i18n" / "en.json").write_text(
        json.dumps(en, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )

    print(f"items +{len(new_item_ids)}, sets +{len(ARMOR_SETS)}, mobs +{len(MOBS)}, locations +{len(LOCATIONS)}")


if __name__ == "__main__":
    main()
