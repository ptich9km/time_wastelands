#!/usr/bin/env python3
"""v0.37: dedicated rocket ammunition for RPGs, bazookas and launchers.

The 32 launchers originally shared `ammo_heavy` with machine guns, so the
Ammunition filter showed only MG belts. This script adds `ammo_rocket`, moves
launchers to it, seeds every shop and writes RU/EN keys. Idempotent.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def save(path: Path, data) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    items_path = DATA / "items.json"
    items = load(items_path)
    ammo = next((item for item in items["items"] if item["id"] == "ammo_rocket"), None)
    if ammo is None:
        anchor = next(
            (index for index, item in enumerate(items["items"]) if item["id"] == "ammo_heavy"),
            len(items["items"]) - 1,
        )
        ammo = {
            "id": "ammo_rocket",
            "type": "ammo",
            "nameKey": "item.ammo_rocket.name",
            "descriptionKey": "item.ammo_rocket.desc",
            "icon": "🚀",
            "iconImage": "/assets/icons/loot/ammo_rocket.png",
            "price": 200,
            "weight": 0.5,
            "ammoType": "rocket",
            "charges": 1,
            "damageBonus": 0,
            "requirements": {},
            "rarity": "uncommon",
            "tags": ["rocket"],
        }
        items["items"].insert(anchor + 1, ammo)
    changed = 0
    for item in items["items"]:
        if item.get("type") == "weapon" and "launcher" in (item.get("tags") or []):
            if item.get("ammoType") != "rocket":
                item["ammoType"] = "rocket"
                changed += 1
    save(items_path, items)
    print(f"launchers moved to rocket ammo: {changed}")

    shops_path = DATA / "shops.json"
    shops = load(shops_path)
    for shop in shops["shops"]:
        stock = shop.setdefault("stock", [])
        if any(entry.get("itemId") == "ammo_rocket" for entry in stock):
            continue
        stock.insert(0, {"itemId": "ammo_rocket", "baseQty": 3})
    save(shops_path, shops)
    print(f"shops updated: {len(shops['shops'])}")

    names = {
        "ru": (
            "Ракета для гранатомёта",
            "Реактивный снаряд для РПГ и базук. Одна упаковка — один выстрел; после выстрела нужна перезарядка.",
        ),
        "en": (
            "Rocket round",
            "A rocket for RPGs and bazookas. One pack is one shot; reload after firing.",
        ),
    }
    for lang, (name, desc) in names.items():
        path = DATA / "i18n" / f"{lang}.json"
        dictionary = load(path)
        dictionary["item.ammo_rocket.name"] = name
        dictionary["item.ammo_rocket.desc"] = desc
        save(path, dictionary)
        print(f"{lang} keys written")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
