#!/usr/bin/env python3
"""v0.65 content pass: office bands, faction kill quests, radio follow-up.

Adds:
  * USA (`pepel_sweep`) and China (`caravan_convoy_guard`) contracts in the
    otherwise empty 4-6 band;
  * one "kill the opposing patrol" quest per faction;
  * the `radio_deal` follow-up quest promised by the `radio_voice` interlude;
  * every RU/EN key those entries need.

The script is idempotent: existing ids/keys are left untouched.

Usage:
    py -3 scripts/add-v065-content.py
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"

MISSIONS = [
    {
        "id": "pepel_sweep",
        "nameKey": "mission.pepel_sweep.name",
        "descriptionKey": "mission.pepel_sweep.desc",
        "officeLocationId": "pepel",
        "battleLocationId": "south_road",
        "factionId": "usa",
        "minLevel": 4,
        "maxLevel": 6,
        "minRank": 2,
        "fee": 90,
        "kit": [{"itemId": "bandage", "qty": 3}],
        "rooms": [
            {"nameKey": "mission.pepel_sweep.room.1", "mobIds": ["marauder", "bandit_brute"]},
            {"nameKey": "mission.pepel_sweep.room.2", "mobIds": ["spore_hound", "spore_hound"]},
            {"nameKey": "mission.pepel_sweep.room.3", "mobIds": ["marauder", "cultist"]},
        ],
        "rewards": {
            "money": 680,
            "reputation": 10,
            "perkPoints": 0,
            "items": [
                {"itemId": "medkit", "qty": 2},
                {"itemId": "ammo_medium", "qty": 2},
                {"itemId": "army_vest", "qty": 1},
            ],
            "tokens": 12,
        },
    },
    {
        "id": "caravan_convoy_guard",
        "nameKey": "mission.caravan_convoy_guard.name",
        "descriptionKey": "mission.caravan_convoy_guard.desc",
        "officeLocationId": "caravan_stop",
        "battleLocationId": "ash_road",
        "factionId": "china",
        "minLevel": 4,
        "maxLevel": 6,
        "minRank": 2,
        "fee": 85,
        "kit": [{"itemId": "bandage", "qty": 3}],
        "rooms": [
            {"nameKey": "mission.caravan_convoy_guard.room.1", "mobIds": ["gray_widow", "cultist"]},
            {"nameKey": "mission.caravan_convoy_guard.room.2", "mobIds": ["spore_wolf", "plague_hound"]},
            {"nameKey": "mission.caravan_convoy_guard.room.3", "mobIds": ["marauder", "bandit_brute"]},
        ],
        "rewards": {
            "money": 660,
            "reputation": 10,
            "perkPoints": 0,
            "items": [
                {"itemId": "medkit", "qty": 2},
                {"itemId": "ammo_medium", "qty": 2},
                {"itemId": "drifter_cap", "qty": 1},
            ],
            "tokens": 12,
        },
    },
]

FACTION_QUESTS = [
    {
        "id": "soviet_patrol_hunt",
        "faction": "soviet",
        "target": "usa_patrol",
        "nameRu": "Американский патруль",
        "nameEn": "American patrol",
        "descRu": "Квартирмейстер отмечает маршруты американских патрулей. Три группы должны не вернуться.",
        "descEn": "The quartermaster marks the American patrol routes. Three squads must not come back.",
        "objRu": "Уничтожить американский патруль",
        "objEn": "Destroy an American patrol",
    },
    {
        "id": "usa_patrol_hunt",
        "faction": "usa",
        "target": "soviet_patrol",
        "nameRu": "Советский патруль",
        "nameEn": "Soviet patrol",
        "descRu": "Квартирмейстер отмечает маршруты советских патрулей. Три группы должны не вернуться.",
        "descEn": "The quartermaster marks the Soviet patrol routes. Three squads must not come back.",
        "objRu": "Уничтожить советский патруль",
        "objEn": "Destroy a Soviet patrol",
    },
    {
        "id": "europe_patrol_hunt",
        "faction": "europe",
        "target": "china_patrol",
        "nameRu": "Китайский патруль",
        "nameEn": "Chinese patrol",
        "descRu": "Квартирмейстер отмечает маршруты китайских патрулей. Три группы должны не вернуться.",
        "descEn": "The quartermaster marks the Chinese patrol routes. Three squads must not come back.",
        "objRu": "Уничтожить китайский патруль",
        "objEn": "Destroy a Chinese patrol",
    },
    {
        "id": "china_patrol_hunt",
        "faction": "china",
        "target": "europe_patrol",
        "nameRu": "Европейский патруль",
        "nameEn": "European patrol",
        "descRu": "Квартирмейстер отмечает маршруты европейских патрулей. Три группы должны не вернуться.",
        "descEn": "The quartermaster marks the European patrol routes. Three squads must not come back.",
        "objRu": "Уничтожить европейский патруль",
        "objEn": "Destroy a European patrol",
    },
]

RADIO_QUEST = {
    "id": "radio_deal",
    "nameKey": "quest.radio_deal.name",
    "descriptionKey": "quest.radio_deal.desc",
    "giverNpcId": "broker",
    "gate": "any",
    "requirements": {"level": 1, "previousQuests": []},
    "objectives": [
        {
            "type": "talk",
            "targetId": "broker",
            "count": 1,
            "descriptionKey": "quest.radio_deal.obj.talk",
        },
        {
            "type": "kill",
            "targetId": "bandit_scout",
            "count": 3,
            "descriptionKey": "quest.radio_deal.obj.kill",
        },
        {
            "type": "fetch",
            "targetId": "rare_crystal",
            "count": 1,
            "descriptionKey": "quest.radio_deal.obj.fetch",
        },
    ],
    "rewards": {
        "xp": 260,
        "money": 320,
        "reputation": 0,
        "items": [{"itemId": "ammo_medium", "qty": 3}],
    },
}

KEYS_RU = {
    "mission.pepel_sweep.name": "Зачистка южной трассы",
    "mission.pepel_sweep.desc": "Американский военкомат хочет убрать банду, осевшую на южной дороге. Три волны, оплата по возвращении.",
    "mission.pepel_sweep.room.1": "Лагерь у обочины",
    "mission.pepel_sweep.room.2": "Споровая стая",
    "mission.pepel_sweep.room.3": "Главарь и культист",
    "mission.caravan_convoy_guard.name": "Охрана каравана",
    "mission.caravan_convoy_guard.desc": "Караванный военкомат ищет людей для сопровождения груза через Пепельную дорогу. Три стычки по пути.",
    "mission.caravan_convoy_guard.room.1": "Пепельная дорога",
    "mission.caravan_convoy_guard.room.2": "Стая у моста",
    "mission.caravan_convoy_guard.room.3": "Последний заслон",
    "quest.soviet_patrol_hunt.name": "Американский патруль",
    "quest.soviet_patrol_hunt.desc": "Квартирмейстер отмечает маршруты американских патрулей. Три группы должны не вернуться.",
    "quest.soviet_patrol_hunt.obj": "Уничтожить американский патруль",
    "quest.usa_patrol_hunt.name": "Советский патруль",
    "quest.usa_patrol_hunt.desc": "Квартирмейстер отмечает маршруты советских патрулей. Три группы должны не вернуться.",
    "quest.usa_patrol_hunt.obj": "Уничтожить советский патруль",
    "quest.europe_patrol_hunt.name": "Китайский патруль",
    "quest.europe_patrol_hunt.desc": "Квартирмейстер отмечает маршруты китайских патрулей. Три группы должны не вернуться.",
    "quest.europe_patrol_hunt.obj": "Уничтожить китайский патруль",
    "quest.china_patrol_hunt.name": "Европейский патруль",
    "quest.china_patrol_hunt.desc": "Квартирмейстер отмечает маршруты европейских патрулей. Три группы должны не вернуться.",
    "quest.china_patrol_hunt.obj": "Уничтожить европейский патруль",
    "quest.radio_deal.name": "Дело с открытой частоты",
    "quest.radio_deal.desc": "Голос по радио заплатил аванс и велел ждать подробностей. Связной — Рыночный брокер в Заре.",
    "quest.radio_deal.obj.talk": "Найти брокера в Заре",
    "quest.radio_deal.obj.kill": "Убрать бандитов, которые мешают сделке",
    "quest.radio_deal.obj.fetch": "Принести редкий кристалл",
    "battle.log.mission_reputation": "Репутация: {faction} {value}",
}

KEYS_EN = {
    "mission.pepel_sweep.name": "South road sweep",
    "mission.pepel_sweep.desc": "The American enlistment office wants the gang on the south road gone. Three waves, paid on return.",
    "mission.pepel_sweep.room.1": "Roadside camp",
    "mission.pepel_sweep.room.2": "Spore pack",
    "mission.pepel_sweep.room.3": "Leader and cultist",
    "mission.caravan_convoy_guard.name": "Caravan escort",
    "mission.caravan_convoy_guard.desc": "The caravan office needs guards for a cargo run across the Ash Road. Three fights on the way.",
    "mission.caravan_convoy_guard.room.1": "Ash road",
    "mission.caravan_convoy_guard.room.2": "Pack at the bridge",
    "mission.caravan_convoy_guard.room.3": "Last roadblock",
    "quest.soviet_patrol_hunt.name": "American patrol",
    "quest.soviet_patrol_hunt.desc": "The quartermaster marks the American patrol routes. Three squads must not come back.",
    "quest.soviet_patrol_hunt.obj": "Destroy an American patrol",
    "quest.usa_patrol_hunt.name": "Soviet patrol",
    "quest.usa_patrol_hunt.desc": "The quartermaster marks the Soviet patrol routes. Three squads must not come back.",
    "quest.usa_patrol_hunt.obj": "Destroy a Soviet patrol",
    "quest.europe_patrol_hunt.name": "Chinese patrol",
    "quest.europe_patrol_hunt.desc": "The quartermaster marks the Chinese patrol routes. Three squads must not come back.",
    "quest.europe_patrol_hunt.obj": "Destroy a Chinese patrol",
    "quest.china_patrol_hunt.name": "European patrol",
    "quest.china_patrol_hunt.desc": "The quartermaster marks the European patrol routes. Three squads must not come back.",
    "quest.china_patrol_hunt.obj": "Destroy a European patrol",
    "quest.radio_deal.name": "The open frequency job",
    "quest.radio_deal.desc": "The voice on the radio paid an advance and promised details. The contact is the market broker in Zarya.",
    "quest.radio_deal.obj.talk": "Find the broker in Zarya",
    "quest.radio_deal.obj.kill": "Remove the bandits blocking the deal",
    "quest.radio_deal.obj.fetch": "Bring a rare crystal",
    "battle.log.mission_reputation": "Reputation: {faction} {value}",
}


def load(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def save(name, payload):
    (DATA / name).write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    missions = load("missions.json")
    existing = {mission["id"] for mission in missions["missions"]}
    for mission in MISSIONS:
        if mission["id"] not in existing:
            missions["missions"].append(mission)
            existing.add(mission["id"])
    save("missions.json", missions)

    quests = load("quests.json")
    qexisting = {quest["id"] for quest in quests["quests"]}
    for entry in FACTION_QUESTS:
        if entry["id"] in qexisting:
            continue
        quests["quests"].append({
            "id": entry["id"],
            "nameKey": f"quest.{entry['id']}.name",
            "descriptionKey": f"quest.{entry['id']}.desc",
            "giverNpcId": f"{entry['faction']}_quartermaster",
            "factionId": entry["faction"],
            "requirements": {"level": 4, "previousQuests": []},
            "objectives": [{
                "type": "kill",
                "targetId": entry["target"],
                "count": 3,
                "descriptionKey": f"quest.{entry['id']}.obj",
            }],
            "rewards": {
                "xp": 300,
                "money": 160,
                "reputation": 20,
                "items": [{"itemId": "ammo_medium", "qty": 2}],
            },
        })
        qexisting.add(entry["id"])
    if RADIO_QUEST["id"] not in qexisting:
        quests["quests"].append(RADIO_QUEST)
    save("quests.json", quests)

    for lang, keys in (("ru", KEYS_RU), ("en", KEYS_EN)):
        path = DATA / "i18n" / f"{lang}.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        for key, value in keys.items():
            data.setdefault(key, value)
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print("v0.65 content added: 2 missions, 5 quests, RU/EN keys")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
