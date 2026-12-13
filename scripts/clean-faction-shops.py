#!/usr/bin/env python3
"""Keep foreign-faction weapons off every faction base counter.

Each territorial faction owns the weapon line it produces. The base shop used to
stock a `factionRep: 0` starter pistol of every other faction (and, after later
content passes, whole imported lines), so the USA base was selling Soviet,
European and Chinese guns. This script removes every weapon/throwable row whose
`faction:<id>` tag does not match the shop it sits in. Untagged improvised and
legacy guns stay on the common counter.

`zarya_shop` is the neutral central city, not a faction base, so it keeps no
faction-tagged weapons at all.

Usage:
    py -3 scripts/clean-faction-shops.py
    py -3 scripts/clean-faction-shops.py --check
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHOPS = ROOT / "data" / "shops.json"
ITEMS = ROOT / "data" / "items.json"

# Faction base shop -> the only faction whose weapons it may sell.
SHOP_FACTION = {
    "soviet_base_shop": "soviet",
    "pepel_shop": "usa",
    "rusty_key_shop": "europe",
    "caravan_shop": "china",
    "zarya_shop": None,
}
WEAPON_TYPES = {"weapon", "throwable"}


def item_faction(item: dict) -> str | None:
    for tag in item.get("tags", []):
        if tag.startswith("faction:"):
            return tag.split(":", 1)[1]
    return None


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true",
                        help="report foreign rows without rewriting the file")
    args = parser.parse_args()

    items = {item["id"]: item for item in json.loads(ITEMS.read_text(encoding="utf-8"))["items"]}
    data = json.loads(SHOPS.read_text(encoding="utf-8"))
    removed = 0
    for shop in data["shops"]:
        owner = SHOP_FACTION.get(shop["id"], "__skip__")
        if owner == "__skip__":
            continue
        kept = []
        for row in shop.get("stock", []):
            item = items.get(row["itemId"])
            faction = item_faction(item) if item else None
            foreign = (
                item is not None
                and item.get("type") in WEAPON_TYPES
                and faction is not None
                and faction != owner
            )
            if foreign:
                removed += 1
                if args.check:
                    print(f"{shop['id']}: would remove {row['itemId']} ({faction})")
                continue
            kept.append(row)
        shop["stock"] = kept

    if args.check:
        print(f"{removed} foreign weapon row(s) would be removed")
        return 0
    SHOPS.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"removed {removed} foreign weapon row(s) from faction shops")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
