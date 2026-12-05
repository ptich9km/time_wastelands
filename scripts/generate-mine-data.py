#!/usr/bin/env python3
"""Generate v0.11 mine locations, the mine catalog and their i18n keys.

Run from the repository root:
    python scripts/generate-mine-data.py

The source list below is the TZ mine catalog supplied for the port. The script
is idempotent: it updates existing generated locations/keys, keeps the legacy
mine locations and never duplicates graph edges.
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"

RADIATION = {
    "low": {"min": 1, "max": 2},
    "medium": {"min": 2, "max": 4},
    "high": {"min": 3, "max": 6},
}

# id, locationId, region, coords, minLevel, dangerBand, theme, mobs, boss, loot,
# gatewayId, chainFrom, existingDungeonId
MINES = [
    ("mine_entrance", "mine_entrance", "New Moscow", (3, 3), 2, "low", "spore",
     ["pipe_rat", "cave_bat", "spore_youth"], ["rat_elder"], ["spore_sample"],
     None, None, "deep_mine_dungeon"),
    ("deep_mine", "deep_mine", "New Moscow", (-4, -2), 3, "medium", "spore",
     ["rot_walker", "spore_hound", "spore_shooter"], ["spore_priest"], ["spore_sample"],
     None, None, None),
    ("coal_pit", "coal_pit", "New Moscow", (-23, -7), 4, "high", "bandit",
     ["rust_digger", "bandit_brute", "cultist"], ["bandit_leader"], ["scrap_metal"],
     None, None, "coal_pit_mine"),
    ("haunted_mine_west", "haunted_mine_west", "New Moscow", (-3, -3), 2, "low", "spore",
     ["pipe_rat", "cave_bat", "spore_youth"], ["rat_elder"], ["spore_sample"],
     "zarya", None, None),
    ("minor_haunted", "minor_haunted", "New Moscow", (0, 3), 2, "low", "animal",
     ["pipe_rat", "ash_dog", "cave_bat"], ["rat_elder"], ["rat_pelt"],
     None, "haunted_mine_west", None),
    ("rocky_mine", "rocky_mine", "New Moscow", (2, 4), 3, "medium", "bandit",
     ["pipe_rat", "bandit_scout", "cave_bat"], ["bandit_brute"], ["scrap_metal"],
     None, "minor_haunted", None),
    ("old_mine", "old_mine", "New Moscow", (4, 0), 3, "medium", "bandit",
     ["rust_digger", "bandit_shooter", "marauder"], ["bandit_leader"], ["old_coin"],
     None, "rocky_mine", None),
    ("east_mine", "east_mine", "New Moscow", (6, 1), 4, "medium", "bandit",
     ["rust_digger", "bandit_brute", "bandit_shooter"], ["bandit_leader"], ["army_tag"],
     None, "old_mine", None),
    ("ancient_mine", "ancient_mine", "New Moscow", (-4, 3), 5, "high", "spore",
     ["rot_walker", "spore_hound", "spore_shaman"], ["spore_priest"], ["spore_sample"],
     None, "east_mine", None),
    ("billy_bounce_mine", "billy_bounce_mine", "Atlantic", (-173, -100), 5, "high", "robot",
     ["robot_arduino", "robot_stm32", "robot_integral"], ["robot_integral"], ["electronics"],
     "soviet_base", None, None),
    ("deadly_yohoho_mine", "deadly_yohoho_mine", "Atlantic", (-170, -96), 6, "high", "robot",
     ["robot_repka_pi", "robot_raspberry_pi", "robot_integral"], ["robot_integral"], ["rare_crystal"],
     None, "billy_bounce_mine", None),
    ("smugglers_mine", "smugglers_mine", "Atlantic", (-174, -103), 6, "high", "robot",
     ["robot_stm32", "robot_orange_pi", "robot_integral"], ["robot_integral"], ["energy_cell"],
     None, "deadly_yohoho_mine", None),
    ("old_desert_mine", "old_desert_mine", "Oasis", (55, 36), 3, "medium", "animal",
     ["ash_dog", "gray_widow", "bandit_scout"], ["mutated_bear"], ["rat_pelt"],
     "caravan_stop", None, None),
    ("prospector_mine", "prospector_mine", "Oasis", (56, 36), 3, "medium", "bandit",
     ["bandit_scout", "bandit_shooter", "marauder"], ["bandit_brute"], ["old_coin"],
     None, "old_desert_mine", None),
    ("minor_haunted_oasis", "minor_haunted_oasis", "Oasis", (57, 32), 3, "medium", "spore",
     ["spore_youth", "spore_hound", "cave_bat"], ["spore_priest"], ["spore_sample"],
     None, "prospector_mine", None),
    ("hotsand_mine", "hotsand_mine", "Oasis", (60, 18), 4, "high", "animal",
     ["gray_widow", "spore_wolf", "plague_hound"], ["mutated_bear"], ["polymer"],
     None, "minor_haunted_oasis", None),
    ("radon_mine", "radon_mine", "Oasis", (60, 31), 5, "high", "spore",
     ["spore_hound", "spore_shooter", "cultist"], ["spore_titan"], ["rare_crystal"],
     None, "hotsand_mine", None),
    ("old_lake_mine", "old_lake_mine", "Neva City", (-30, -60), 4, "medium", "spore",
     ["spore_youth", "spore_hound", "plague_hound"], ["spore_priest"], ["spore_sample"],
     "quiet_domes", None, None),
    ("abandoned_mine_1", "abandoned_mine_1", "Neva City", (-35, -56), 5, "high", "spore",
     ["spore_hound", "spore_shooter", "spore_brute"], ["spore_titan"], ["polymer"],
     None, "old_lake_mine", None),
    ("abandoned_mine_2", "abandoned_mine_2", "Neva City", (-33, -53), 5, "high", "spore",
     ["rot_walker", "spore_shaman", "spore_brute"], ["spore_titan"], ["rare_crystal"],
     None, "abandoned_mine_1", None),
    ("abandoned_mine_3", "abandoned_mine_3", "Neva City", (-30, -54), 6, "high", "spore",
     ["spore_priest", "spore_brute", "spore_shooter"], ["spore_titan"], ["rare_crystal"],
     None, "abandoned_mine_2", None),
    ("unknown_mine", "unknown_mine", "Shelter City", (73, -63), 5, "high", "spore",
     ["rot_walker", "spore_shooter", "cultist"], ["spore_priest"], ["spore_sample"],
     "hunter_camp", None, None),
    ("deadly_desert_mine", "deadly_desert_mine", "Shelter City", (74, -69), 6, "high", "animal",
     ["spore_wolf", "plague_hound", "mutated_bear"], ["spore_titan"], ["polymer"],
     None, "unknown_mine", None),
    ("hazardous_mine", "hazardous_mine", "Shelter City", (76, -66), 7, "high", "spore",
     ["spore_hound", "spore_brute", "spore_priest"], ["spore_titan"], ["rare_crystal"],
     None, "deadly_desert_mine", None),
    ("deadly_warehouse_mine", "deadly_warehouse_mine", "Syn City", (173, 179), 6, "high", "robot",
     ["robot_arduino", "robot_raspberry_pi", "robot_integral"], ["robot_integral"], ["electronics"],
     "rusty_key", None, None),
    ("rusted_tunnels_mine", "rusted_tunnels_mine", "Syn City", (173, 173), 7, "high", "robot",
     ["robot_stm32", "robot_orange_pi", "robot_integral"], ["robot_integral"], ["energy_cell"],
     None, "deadly_warehouse_mine", None),
    ("toxic_caves_mine", "toxic_caves_mine", "Syn City", (176, 174), 7, "high", "spore",
     ["spore_shooter", "spore_brute", "cultist"], ["spore_titan"], ["rare_crystal"],
     None, "rusted_tunnels_mine", None),
    ("deadly_perun_mine", "deadly_perun_mine", "Kitezh", (61, -155), 6, "high", "animal",
     ["spore_wolf", "mutated_bear", "spore_hound"], ["spore_titan"], ["polymer"],
     "hunter_camp", None, None),
    ("rod_mine", "rod_mine", "Kitezh", (62, -160), 7, "high", "spore",
     ["spore_shaman", "spore_brute", "spore_priest"], ["spore_titan"], ["rare_crystal"],
     None, "deadly_perun_mine", None),
    ("svarog_mine", "svarog_mine", "Kitezh", (58, -160), 7, "high", "robot",
     ["robot_integral", "robot_orange_pi", "robot_raspberry_pi"], ["robot_integral"], ["energy_cell"],
     None, "rod_mine", None),
    ("deadly_witch_mine", "deadly_witch_mine", "Babylon", (96, 144), 6, "high", "bandit",
     ["marauder", "bandit_shooter", "bandit_brute"], ["bandit_leader"], ["army_tag"],
     "caravan_stop", None, None),
    ("burned_mine", "burned_mine", "Babylon", (99, 140), 7, "high", "bandit",
     ["cultist", "bandit_brute", "bandit_shooter"], ["bandit_leader"], ["rare_crystal"],
     None, "deadly_witch_mine", None),
    ("castle_mine", "castle_mine", "Babylon", (100, 138), 7, "high", "bandit",
     ["bandit_brute", "bandit_leader", "cultist"], ["bandit_leader"], ["old_coin"],
     None, "burned_mine", None),
    ("al_hatir_mine", "al_hatir_mine", "Al-Kabul", (139, 33), 6, "high", "bandit",
     ["marauder", "cultist", "bandit_shooter"], ["bandit_leader"], ["army_tag"],
     "rusty_key", None, None),
    ("al_amik_mine", "al_amik_mine", "Al-Kabul", (143, 31), 7, "high", "bandit",
     ["bandit_brute", "cultist", "marauder"], ["bandit_leader"], ["rare_crystal"],
     None, "al_hatir_mine", None),
    ("al_maut_mine", "al_maut_mine", "Al-Kabul", (138, 28), 7, "high", "spore",
     ["spore_shooter", "cultist", "spore_brute"], ["spore_titan"], ["rare_crystal"],
     None, "al_amik_mine", None),
]

# Russian and English display names. Existing IDs keep their original key names.
NAMES = {
    "mine_entrance": ("Заброшенная шахта", "Haunted Mine"),
    "deep_mine": ("Глубокая шахта", "Deep Mine"),
    "coal_pit": ("Старый золотой рудник", "Old Gold Mine"),
    "haunted_mine_west": ("Заброшенная шахта II", "Haunted Mine II"),
    "minor_haunted": ("Малая шахта «Призрак»", "Minor Haunted Mine"),
    "rocky_mine": ("Скальная шахта", "Rocky Mine"),
    "old_mine": ("Старая шахта", "Old Mine"),
    "east_mine": ("Восточная шахта", "East Mine"),
    "ancient_mine": ("Древняя шахта", "Ancient Mine"),
    "billy_bounce_mine": ("Шахта Билли Бонса", "Billy Bounce Mine"),
    "deadly_yohoho_mine": ("Шахта Йо-хо-хо", "Yo-ho-ho Mine"),
    "smugglers_mine": ("Контрабандистская шахта", "Smuggler's Mine"),
    "old_desert_mine": ("Шахта Старой Пустыни", "Old Desert Mine"),
    "prospector_mine": ("Шахта Старателя", "Prospector Mine"),
    "minor_haunted_oasis": ("Малая шахта «Призрак» (Оазис)", "Minor Haunted Mine (Oasis)"),
    "hotsand_mine": ("Шахта ХотСэнд", "HotSand Mine"),
    "radon_mine": ("Радоновая шахта", "Radon Mine"),
    "old_lake_mine": ("Старая Озёрная шахта", "Old Lake Mine"),
    "abandoned_mine_1": ("Заброшенная шахта I", "Abandoned Mine I"),
    "abandoned_mine_2": ("Заброшенная шахта II", "Abandoned Mine II"),
    "abandoned_mine_3": ("Заброшенная шахта III", "Abandoned Mine III"),
    "unknown_mine": ("Неизвестная шахта", "Unknown Mine"),
    "deadly_desert_mine": ("Смертельная пустынная шахта", "Deadly Desert Mine"),
    "hazardous_mine": ("Опасная шахта", "Hazardous Mine"),
    "deadly_warehouse_mine": ("Смертельный склад", "Deadly Warehouse"),
    "rusted_tunnels_mine": ("Ржавые тоннели", "Rusted Tunnels"),
    "toxic_caves_mine": ("Токсичные пещеры", "Toxic Caves"),
    "deadly_perun_mine": ("Шахта Перуна", "Deadly Perun Mine"),
    "rod_mine": ("Родовая шахта", "Rod Mine"),
    "svarog_mine": ("Шахта Сварога", "Svarog Mine"),
    "deadly_witch_mine": ("Шахта Ведьмы", "Deadly Witch Mine"),
    "burned_mine": ("Сожжённая шахта", "Burned Mine"),
    "castle_mine": ("Замковая шахта", "Castle Mine"),
    "al_hatir_mine": ("Шахта Аль-Хатир", "Al-Hatir Mine"),
    "al_amik_mine": ("Шахта Аль-Амик", "Al-Amir Mine"),
    "al_maut_mine": ("Шахта Аль-Маут", "Al-Maut Mine"),
}

THEME_DESC = {
    "spore": ("Гниль проросла сквозь крепь; воздух сладкий и тяжёлый.", "The rot has grown through the supports; the air is sweet and heavy."),
    "bandit": ("Здесь ещё держат оборону люди — или то, что от них осталось.", "People still hold this place — or what is left of them."),
    "animal": ("Тоннели пахнут зверем; стаи делят их с тем, кто крупнее.", "The tunnels smell of beasts; packs share them with something larger."),
    "robot": ("Ржавые машины всё ещё патрулируют штольни.", "Rusted machines still patrol the drifts."),
    "mixed": ("Шахта собрала всех, кому больше некуда идти.", "The mine has collected everyone with nowhere left to go."),
}

def dungeon_id(entry: dict) -> str:
    return entry.get("existingDungeonId") or f"mine_{entry['id']}"

def key(base: str) -> str:
    return base

def main() -> None:
    world = json.loads((DATA / "world.json").read_text(encoding="utf-8"))
    locations = {loc["id"]: loc for loc in world["locations"]}
    catalog = []
    for item in MINES:
        (mid, location_id, region, coords, min_level, band, theme, mobs, boss, loot,
         gateway, chain_from, existing) = item
        entry = {
            "id": mid,
            "locationId": location_id,
            "region": region,
            "minLevel": min_level,
            "dangerBand": band,
            "theme": theme,
            "mobIds": mobs,
            "bossMobIds": boss,
            "lootItemIds": loot,
        }
        if existing:
            entry["existingDungeonId"] = existing
        catalog.append(entry)

        loc = locations.get(location_id)
        if loc is None:
            loc = {
                "id": location_id,
                "type": "mine",
                "nameKey": f"location.{location_id}.name",
                "descriptionKey": f"location.{location_id}.desc",
                "ambientKeys": [
                    f"location.{location_id}.ambient.1",
                    f"location.{location_id}.ambient.2",
                ],
                "coords": {"x": coords[0], "y": coords[1]},
                "dangerLevel": 15 if band == "low" else 20 if band == "medium" else 30,
                "levelRange": [min_level, min(10, min_level + 3)],
                "connections": [],
                "spawnTable": [],
                "cover": True,
                "radiation": RADIATION[band],
                "art": {
                    "sky": ["#1a1614", "#0f0c0a"],
                    "ground": "#0f0c0a",
                    "silhouettes": [
                        {"type": "cave", "x": 0.5, "y": 0.6, "scale": 1.4, "color": "#000000"},
                        {"type": "cover_box", "x": 0.25, "y": 0.85, "scale": 0.8, "color": "#000000"},
                    ],
                },
            }
            world["locations"].append(loc)
            locations[location_id] = loc
        else:
            # Legacy mine IDs stay; only their TZ position and flavor change.
            loc["coords"] = {"x": coords[0], "y": coords[1]}
            loc["radiation"] = RADIATION[band]
            loc["levelRange"] = [min_level, min(10, min_level + 3)]
            loc["dangerLevel"] = 15 if band == "low" else 20 if band == "medium" else 30
            loc["nameKey"] = f"location.{location_id}.name"
            loc["descriptionKey"] = f"location.{location_id}.desc"
            loc["ambientKeys"] = [
                f"location.{location_id}.ambient.1",
                f"location.{location_id}.ambient.2",
            ]

        if gateway:
            for_a = loc
            for_b = locations[gateway]
            if not any(c["to"] == gateway for c in for_a["connections"]):
                for_a["connections"].append({"to": gateway, "type": "road"})
            if not any(c["to"] == location_id for c in for_b["connections"]):
                for_b["connections"].append({"to": location_id, "type": "road"})
        if chain_from:
            for_a = loc
            for_b = locations[chain_from]
            if not any(c["to"] == chain_from for c in for_a["connections"]):
                for_a["connections"].append({"to": chain_from, "type": "plain"})
            if not any(c["to"] == location_id for c in for_b["connections"]):
                for_b["connections"].append({"to": location_id, "type": "plain"})

    # Zarya is the neutral city at the centre of the TZ map.
    locations["zarya"]["coords"] = {"x": 0, "y": 0}
    world["version"] = "1.4"

    (DATA / "mine-catalog.json").write_text(
        json.dumps({"version": "1.0", "mines": catalog}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    (DATA / "world.json").write_text(
        json.dumps(world, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    blockades = {
        "version": "1.0",
        "blockades": [
            {
                "id": "old_crossing_roadblock",
                "locationId": "old_crossing",
                "nameKey": "blockade.old_crossing.name",
                "descriptionKey": "blockade.old_crossing.desc",
                "dangerBand": "medium",
                "mobIds": ["bandit_scout", "bandit_shooter", "bandit_brute"],
            },
            {
                "id": "south_road_roadblock",
                "locationId": "south_road",
                "nameKey": "blockade.south_road.name",
                "descriptionKey": "blockade.south_road.desc",
                "dangerBand": "low",
                "mobIds": ["marauder", "bandit_scout", "ash_dog"],
            },
        ],
    }
    (DATA / "blockades.json").write_text(
        json.dumps(blockades, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    for lang in ("ru", "en"):
        path = DATA / "i18n" / f"{lang}.json"
        dict_data = json.loads(path.read_text(encoding="utf-8"))
        lang_idx = 0 if lang == "ru" else 1
        for item in MINES:
            (mid, location_id, region, coords, min_level, band, theme, mobs, boss, loot,
             gateway, chain_from, existing) = item
            name = NAMES[mid][lang_idx]
            desc_ru, desc_en = THEME_DESC[theme]
            if lang == "ru":
                dict_data[f"location.{location_id}.name"] = name
                dict_data[f"location.{location_id}.desc"] = (
                    f"{region}. {desc_ru} Заброшенная выработка на {min_level}+ уровень."
                )
                dict_data[f"location.{location_id}.ambient.1"] = f"Где-то в глубине капает вода — {name}."
                dict_data[f"location.{location_id}.ambient.2"] = "Воздух горчит от пыли и радиации."
            else:
                dict_data[f"location.{location_id}.name"] = name
                dict_data[f"location.{location_id}.desc"] = (
                    f"{region}. {desc_en} An abandoned working for level {min_level}+."
                )
                dict_data[f"location.{location_id}.ambient.1"] = f"Water drips somewhere deep inside {name}."
                dict_data[f"location.{location_id}.ambient.2"] = "The air is bitter with dust and radiation."
            did = dungeon_id({"id": mid, "existingDungeonId": existing})
            if existing:
                continue
            if lang == "ru":
                dict_data[f"dungeon.{did}.name"] = name
                dict_data[f"dungeon.{did}.desc"] = f"{region}. {desc_ru} Глубина 10×10 клеток, 100 забоев."
                dict_data[f"dungeon.{did}.entrance"] = "Вход в шахту"
                dict_data[f"dungeon.{did}.cell"] = "Штольня"
                dict_data[f"dungeon.{did}.boss"] = "Логово хозяина шахты"
            else:
                dict_data[f"dungeon.{did}.name"] = name
                dict_data[f"dungeon.{did}.desc"] = f"{region}. {desc_en} A 10x10 mine with 100 cells."
                dict_data[f"dungeon.{did}.entrance"] = "Mine entrance"
                dict_data[f"dungeon.{did}.cell"] = "Drift"
                dict_data[f"dungeon.{did}.boss"] = "Mine boss lair"

        if lang == "ru":
            dict_data["blockade.old_crossing.name"] = "Заслон на Старом перекрёстке"
            dict_data["blockade.old_crossing.desc"] = "Бандиты перекрыли перекрёсток. Пока заслон стоит, дорога закрыта."
            dict_data["blockade.south_road.name"] = "Заслон на Южной дороге"
            dict_data["blockade.south_road.desc"] = "Мародёры и их псы держат южный тракт. Нужно пробиваться с боем."
        else:
            dict_data["blockade.old_crossing.name"] = "Old Crossroads Blockade"
            dict_data["blockade.old_crossing.desc"] = "Bandits have sealed the crossroads. The road stays closed until they are cleared."
            dict_data["blockade.south_road.name"] = "South Road Blockade"
            dict_data["blockade.south_road.desc"] = "Marauders and their dogs hold the southern road. Force your way through."
        path.write_text(
            json.dumps(dict_data, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
            encoding="utf-8",
        )

    print(f"generated {len(MINES)} mines, {len(world['locations'])} locations")


if __name__ == "__main__":
    main()
