#!/usr/bin/env python3
"""Promote three reserve interlude landscapes into real cards.

`import/interlude_cards.png` painted seven unrequested landscapes in the cells
that were reserved for future cards. Three of them fit situations the interlude
engine can express today (empty road loot, a ruin cache, a junkyard trader), so
they are copied to runtime and added to `data/interludes.json`. The other four
stay source-only and are listed in `docs/art-reserve.md`.

Idempotent: existing artIds and data entries are left untouched.

Usage:
    py -3 scripts/add-interlude-reserve.py
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "import" / "interlude_cards"
OUT = ROOT / "client" / "assets" / "interludes"
DATA = ROOT / "data"

CARDS = [
    {
        "id": "open_road",
        "artId": "open_road",
        "source": "09_open_road.png",
        "titleKey": "interlude.open_road.title",
        "bodyKey": "interlude.open_road.body",
        "art": "Open road with a cracked asphalt line and rusted roadside junk.",
        "weight": 8,
        "cooldownMinutes": 45,
        "expiresMinutes": 10,
        "conditions": {"locationTypes": ["road"], "safeZone": "no", "minDanger": 10, "controller": "any"},
        "choices": [
            {
                "id": "search",
                "effects": {"items": [{"itemId": "scrap_metal", "qty": 2}, {"itemId": "polymer", "qty": 1}]},
            },
            {"id": "drive", "effects": {}},
        ],
    },
    {
        "id": "ruin_cache",
        "artId": "ruins",
        "source": "10_ruins.png",
        "titleKey": "interlude.ruin_cache.title",
        "bodyKey": "interlude.ruin_cache.body",
        "art": "Collapsed concrete ruins with a dark cellar opening.",
        "weight": 8,
        "cooldownMinutes": 50,
        "expiresMinutes": 10,
        "conditions": {"locationTypes": ["ruins"], "safeZone": "no", "minDanger": 20, "controller": "any"},
        "choices": [
            {"id": "open", "effects": {"openPoi": True}},
            {"id": "leave", "effects": {}},
        ],
    },
    {
        "id": "scrap_dealer",
        "artId": "junkyard",
        "source": "11_junkyard.png",
        "titleKey": "interlude.scrap_dealer.title",
        "bodyKey": "interlude.scrap_dealer.body",
        "art": "Junkyard of stripped cars and stacked scrap under a dusty sun.",
        "weight": 8,
        "cooldownMinutes": 45,
        "expiresMinutes": 10,
        "conditions": {"locationTypes": ["waste"], "safeZone": "no", "minDanger": 15, "controller": "any"},
        "choices": [
            {
                "id": "buy",
                "effects": {"money": -90, "items": [{"itemId": "ammo_medium", "qty": 2}]},
            },
            {"id": "leave", "effects": {}},
        ],
    },
]

KEYS_RU = {
    "interlude.open_road.title": "Пустая трасса",
    "interlude.open_road.body": "Дорога уходит в пыль. У обочины ржавеет брошенный кузов, рядом — россыпь металла и обрывки полимера.",
    "interlude.open_road.search.label": "Порыться в обломках",
    "interlude.open_road.search.hint": "Металл и полимер",
    "interlude.open_road.search.result": "В кузове нашлось немного целого металла и полимера.",
    "interlude.open_road.drive.label": "Ехать дальше",
    "interlude.open_road.drive.hint": "Ничего не меняется",
    "interlude.open_road.drive.result": "Ты прибавляешь газу и оставляешь кузов ржаветь дальше.",
    "interlude.ruin_cache.title": "Схрон в руинах",
    "interlude.ruin_cache.body": "Среди бетонных плит видна тёмная ниша. Похоже, кто-то прятал здесь припасы — или прячется до сих пор.",
    "interlude.ruin_cache.open.label": "Заглянуть внутрь",
    "interlude.ruin_cache.open.hint": "Может быть тайник",
    "interlude.ruin_cache.open.result": "Ты разбираешь завал и находишь место для тайника. Метка уже на карте.",
    "interlude.ruin_cache.leave.label": "Обойти стороной",
    "interlude.ruin_cache.leave.hint": "Ничего не меняется",
    "interlude.ruin_cache.leave.result": "Ты не трогаешь нишу и уходишь по своим делам.",
    "interlude.scrap_dealer.title": "Скупщик на свалке",
    "interlude.scrap_dealer.body": "Между остовами машин сидит человек с ящиком патронов. Он готов уступить часть запаса, если есть чем заплатить.",
    "interlude.scrap_dealer.buy.label": "Купить патроны",
    "interlude.scrap_dealer.buy.hint": "−90 жетонов",
    "interlude.scrap_dealer.buy.result": "Скупщик отсчитывает патроны и прячет жетоны в ящик.",
    "interlude.scrap_dealer.leave.label": "Пройти мимо",
    "interlude.scrap_dealer.leave.hint": "Ничего не меняется",
    "interlude.scrap_dealer.leave.result": "Ты оставляешь скупщика с его товаром.",
}

KEYS_EN = {
    "interlude.open_road.title": "The empty road",
    "interlude.open_road.body": "The road disappears into dust. A rusted wreck sits on the shoulder, surrounded by loose metal and scraps of polymer.",
    "interlude.open_road.search.label": "Search the wreck",
    "interlude.open_road.search.hint": "Metal and polymer",
    "interlude.open_road.search.result": "The cab still holds some sound metal and polymer.",
    "interlude.open_road.drive.label": "Drive on",
    "interlude.open_road.drive.hint": "Nothing changes",
    "interlude.open_road.drive.result": "You speed up and leave the wreck to rust.",
    "interlude.ruin_cache.title": "The ruin cache",
    "interlude.ruin_cache.body": "A dark niche shows between the concrete slabs. Someone hid supplies here — or is hiding here still.",
    "interlude.ruin_cache.open.label": "Look inside",
    "interlude.ruin_cache.open.hint": "Might be a cache",
    "interlude.ruin_cache.open.result": "You clear the rubble and find a place for a cache. It is marked on the map.",
    "interlude.ruin_cache.leave.label": "Walk around",
    "interlude.ruin_cache.leave.hint": "Nothing changes",
    "interlude.ruin_cache.leave.result": "You leave the niche alone and move on.",
    "interlude.scrap_dealer.title": "The junkyard dealer",
    "interlude.scrap_dealer.body": "A man with an ammo crate sits between stripped car bodies. He will part with some of the stock if you can pay.",
    "interlude.scrap_dealer.buy.label": "Buy ammo",
    "interlude.scrap_dealer.buy.hint": "-90 tags",
    "interlude.scrap_dealer.buy.result": "The dealer counts out the rounds and pockets your tags.",
    "interlude.scrap_dealer.leave.label": "Walk past",
    "interlude.scrap_dealer.leave.hint": "Nothing changes",
    "interlude.scrap_dealer.leave.result": "You leave the dealer with his stock.",
}


def choice_entry(card, choice):
    prefix = f"interlude.{card['id']}.{choice['id']}"
    return {
        "id": choice["id"],
        "labelKey": f"{prefix}.label",
        "hintKey": f"{prefix}.hint",
        "requires": {},
        "effects": choice["effects"],
    }


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    for card in CARDS:
        source = SOURCE / card["source"]
        target = OUT / f"{card['artId']}.png"
        if source.exists() and not target.exists():
            shutil.copy2(source, target)
            print(f"copied {target.relative_to(ROOT)}")
        if not target.exists():
            print(f"WARNING missing source art for {card['id']}")

    data = json.loads((DATA / "interludes.json").read_text(encoding="utf-8"))
    existing = {card["id"] for card in data["interludes"]}
    for card in CARDS:
        if card["id"] in existing:
            continue
        data["interludes"].append({
            "id": card["id"],
            "titleKey": card["titleKey"],
            "bodyKey": card["bodyKey"],
            "artId": card["artId"],
            "weight": card["weight"],
            "cooldownMinutes": card["cooldownMinutes"],
            "expiresMinutes": card["expiresMinutes"],
            "conditions": card["conditions"],
            "choices": [choice_entry(card, choice) for choice in card["choices"]],
        })
    (DATA / "interludes.json").write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    for lang, keys in (("ru", KEYS_RU), ("en", KEYS_EN)):
        path = DATA / "i18n" / f"{lang}.json"
        payload = json.loads(path.read_text(encoding="utf-8"))
        for key, value in keys.items():
            payload.setdefault(key, value)
        path.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
    print("interlude reserve cards added")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
