#!/usr/bin/env python3
"""v1.03: add five high-level mobs that fill the empty levels 11/13/17/21/24.

Idempotent: existing entries with the same id are left untouched except for
spawn-table references. Sprites come from scripts/gen-missing-level-mobs-art.py
plus art_extraction/tools/gold_variant.py.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def loot(tags: tuple[int, int], rare: list[tuple[str, int, tuple[int, int]]]) -> dict:
    return {
        "guaranteed": [{"itemId": "army_tag", "weight": 1, "qty": list(tags)}],
        "rare": [
            {"itemId": item_id, "weight": weight, "qty": list(qty)}
            for item_id, weight, qty in rare
        ],
    }


ELITE = {
    "hpMult": 1.5,
    "dmgMult": 1.3,
    "xpMult": 2,
    "rareChanceBonus": 0.15,
}

NEW_MOBS = [
    {
        "id": "cinder_dog",
        "nameKey": "mob.cinder_dog.name",
        "descriptionKey": "mob.cinder_dog.desc",
        "level": 11,
        "hp": 390,
        "stats": {"str": 20, "agi": 22, "int": 10, "end": 18, "per": 20, "intel": 10},
        "attack": {"min": 30, "max": 45, "pen": 34, "range": 1},
        "ai": "pack",
        "abilities": [],
        "moveAp": 4,
        "attackAp": 8,
        "xp": 0,
        "loot": loot((10, 20), [("rare_crystal", 10, (1, 1)), ("ammo_medium", 25, (1, 2)), ("stimpack", 18, (1, 2))]),
        "spawnLevelRange": [10, 12],
        "tags": ["animal", "dog", "pack"],
    },
    {
        "id": "steel_ripper",
        "nameKey": "mob.steel_ripper.name",
        "descriptionKey": "mob.steel_ripper.desc",
        "level": 13,
        "hp": 540,
        "stats": {"str": 24, "agi": 14, "int": 20, "end": 22, "per": 18, "intel": 20},
        "attack": {"min": 38, "max": 58, "pen": 42, "range": 1, "damageType": "energy"},
        "ai": "brute",
        "abilities": [],
        "moveAp": 4,
        "attackAp": 8,
        "xp": 0,
        "loot": loot((12, 24), [("electronics", 35, (1, 2)), ("rare_crystal", 12, (1, 1)), ("ammo_heavy", 22, (1, 2))]),
        "spawnLevelRange": [12, 14],
        "tags": ["robot", "construct"],
    },
    {
        "id": "spore_stalker",
        "nameKey": "mob.spore_stalker.name",
        "descriptionKey": "mob.spore_stalker.desc",
        "level": 17,
        "hp": 920,
        "stats": {"str": 28, "agi": 24, "int": 22, "end": 26, "per": 28, "intel": 20},
        "attack": {"min": 54, "max": 82, "pen": 49, "range": 4, "damageType": "radiation"},
        "ai": "skirmisher",
        "abilities": [],
        "moveAp": 4,
        "attackAp": 8,
        "xp": 0,
        "loot": loot((14, 28), [("rare_crystal", 14, (1, 2)), ("ammo_heavy", 25, (1, 2)), ("psi_kit_crude", 15, (1, 1))]),
        "spawnLevelRange": [16, 18],
        "tags": ["spore", "humanoid", "ranged", "elite_candidate"],
        "elite": ELITE,
    },
    {
        "id": "rust_titan",
        "nameKey": "mob.rust_titan.name",
        "descriptionKey": "mob.rust_titan.desc",
        "level": 21,
        "hp": 1450,
        "stats": {"str": 34, "agi": 18, "int": 26, "end": 32, "per": 24, "intel": 24},
        "attack": {"min": 70, "max": 104, "pen": 57, "range": 1, "damageType": "energy"},
        "ai": "brute",
        "abilities": [],
        "moveAp": 4,
        "attackAp": 8,
        "xp": 0,
        "loot": loot((16, 32), [("electronics", 40, (1, 3)), ("rare_crystal", 18, (1, 2)), ("ammo_heavy", 25, (1, 3))]),
        "spawnLevelRange": [20, 22],
        "tags": ["robot", "construct", "elite_candidate"],
        "elite": ELITE,
    },
    {
        "id": "plague_wraith",
        "nameKey": "mob.plague_wraith.name",
        "descriptionKey": "mob.plague_wraith.desc",
        "level": 24,
        "hp": 1800,
        "stats": {"str": 34, "agi": 28, "int": 30, "end": 34, "per": 32, "intel": 28},
        "attack": {"min": 82, "max": 122, "pen": 62, "range": 2, "damageType": "radiation"},
        "ai": "aggressive",
        "abilities": [],
        "moveAp": 4,
        "attackAp": 8,
        "xp": 0,
        "loot": loot((18, 36), [("rare_crystal", 22, (1, 2)), ("psi_kit_fine", 15, (1, 1)), ("stimpack", 25, (1, 2))]),
        "spawnLevelRange": [23, 25],
        "tags": ["spore", "undead", "elite_candidate"],
        "elite": ELITE,
    },
]

I18N = {
    "ru": {
        "mob.cinder_dog.name": "Пепельный пёс",
        "mob.cinder_dog.desc": "Обугленный был, чьи рёбра ещё тлеют. Охотится стаей и чует тепло за стенами.",
        "mob.steel_ripper.name": "Стальной разрыватель",
        "mob.steel_ripper.desc": "Двурукий робот с дисковыми пилами. Медленно подходит, но перемалывает броню вместе с костями.",
        "mob.spore_stalker.name": "Споровый ловчий",
        "mob.spore_stalker.desc": "Высокий грибовидный стрелок. Держит дистанцию и бьёт радиоактивными спорами из-под шляпки.",
        "mob.rust_titan.name": "Ржавый титан",
        "mob.rust_titan.desc": "Довоенный грузовой автомат, сросшийся с бронёй. Его ядро всё ещё светится, а кулак всё ещё ломает бетон.",
        "mob.plague_wraith.name": "Чумной призрак",
        "mob.plague_wraith.desc": "Бесплотная тень в противогазе, оставляющая за собой шлейф спор. Пули проходят сквозь дым, но не сквозь его взгляд.",
    },
    "en": {
        "mob.cinder_dog.name": "Cinder Hound",
        "mob.cinder_dog.desc": "A charred hound with ribs still glowing. Hunts in packs and smells warmth through walls.",
        "mob.steel_ripper.name": "Steel Ripper",
        "mob.steel_ripper.desc": "A two-armed robot with circular saws. Slow to close in, but it grinds armour down to the bone.",
        "mob.spore_stalker.name": "Spore Stalker",
        "mob.spore_stalker.desc": "A tall mushroom stalker. Keeps its distance and fires radioactive spores from under its cap.",
        "mob.rust_titan.name": "Rust Titan",
        "mob.rust_titan.desc": "A pre-war cargo automaton fused with scrap armour. Its core still glows and its fist still breaks concrete.",
        "mob.plague_wraith.name": "Plague Wraith",
        "mob.plague_wraith.desc": "A weightless shadow in a gas mask that trails spores behind it. Bullets pass through the haze, not its gaze.",
    },
}

WORLD_SPAWNS = {
    "dead_facility": [("steel_ripper", 15), ("spore_stalker", 12), ("rust_titan", 8)],
    "obsidian_quarry": [("steel_ripper", 20), ("spore_stalker", 18), ("rust_titan", 12)],
    "sunken_city": [("spore_stalker", 25), ("rust_titan", 15)],
    "hell_gate": [("spore_stalker", 20), ("rust_titan", 15), ("plague_wraith", 15)],
}

MINE_POOLS = {
    "toxic_caves_mine": "cinder_dog",
    "svarog_mine": "cinder_dog",
    "castle_mine": "cinder_dog",
    "al_maut_mine": "cinder_dog",
}


def write_json(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    mobs_path = ROOT / "data" / "mobs.json"
    mobs_data = json.loads(mobs_path.read_text(encoding="utf-8"))
    existing = {m["id"]: m for m in mobs_data["mobs"]}
    added = 0
    for mob in NEW_MOBS:
        if mob["id"] not in existing:
            mobs_data["mobs"].append(mob)
            existing[mob["id"]] = mob
            added += 1
    write_json(mobs_path, mobs_data)
    print(f"mobs added: {added}")

    for lang, keys in I18N.items():
        path = ROOT / "data" / "i18n" / f"{lang}.json"
        raw = json.loads(path.read_text(encoding="utf-8"))
        dict_ = raw.get("dict", raw)
        changed = 0
        for key, value in keys.items():
            if dict_.get(key) != value:
                dict_[key] = value
                changed += 1
        write_json(path, raw)
        print(f"{lang} keys updated: {changed}")

    world_path = ROOT / "data" / "world.json"
    world = json.loads(world_path.read_text(encoding="utf-8"))
    spawn_changed = 0
    for loc in world["locations"]:
        extra = WORLD_SPAWNS.get(loc["id"])
        if not extra:
            continue
        table = loc.get("spawnTable") or []
        have = {row["mobId"] for row in table}
        for mob_id, weight in extra:
            if mob_id not in have:
                table.append({"mobId": mob_id, "weight": weight, "min": 1, "max": 1})
                spawn_changed += 1
        loc["spawnTable"] = table
    write_json(world_path, world)
    print(f"world spawn rows added: {spawn_changed}")

    catalog_path = ROOT / "data" / "mine-catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    pool_changed = 0
    for mine in catalog["mines"]:
        mob_id = MINE_POOLS.get(mine["id"])
        if mob_id and mob_id not in mine["mobIds"]:
            mine["mobIds"].append(mob_id)
            pool_changed += 1
    write_json(catalog_path, catalog)
    print(f"mine pool rows added: {pool_changed}")


if __name__ == "__main__":
    main()
