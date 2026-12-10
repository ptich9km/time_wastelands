#!/usr/bin/env python3
"""v0.38: normalize the generated high-level armour variants to their tier.

The `tz_l9..l21` sets were generated on the former 9-21 level curve (armour =
tier-8 template * (1 + (level-8) * classScale)) and later folded into tiers
6-8. Their gates are now 14/15/16 (tier 6), 17/18/19 (tier 7) and 20/21/22
(tier 8), so a former level-9 set was ~2x the base tier-6 set.

This script rescales every `tz_l*` armour set to the BASE set of its current
tier and class, with a small within-tier premium (2% per former level, so the
last level of a tier is at most +8%). All hit zones scale by the same factor,
which preserves the variant's silhouette. Item tier, requirements and set ids
are not touched; weapons are out of scope.

Run after `scripts/retier-equipment.py`:

    python3 scripts/normalize-variant-armor.py
"""

from __future__ import annotations

import json
import re
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
ITEM_LEVEL_RE = re.compile(r"^tz_l(\d+)_")
PREMIIUM_PER_LEVEL = 0.02


def load(name: str) -> dict:
    with (DATA / name).open(encoding="utf-8") as handle:
        return json.load(handle)


def save(name: str, payload: dict) -> None:
    with (DATA / name).open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")


def base_set_for(sets: list[dict], tier: int, weight_class: str) -> dict | None:
    for entry in sets:
        if entry["level"] != tier or entry["weightClass"] != weight_class:
            continue
        if str(entry["id"]).startswith("tz_l"):
            continue
        return entry
    return None


def main() -> None:
    items_file = load("items.json")
    sets_file = load("armor-sets.json")
    items = {item["id"]: item for item in items_file["items"]}
    sets = sets_file["sets"]

    variants = []
    for entry in sets:
        if not str(entry["id"]).startswith("tz_l"):
            continue
        match = ITEM_LEVEL_RE.match(str(entry["id"]))
        if not match:
            continue
        variants.append((entry, int(match.group(1))))

    # Rank the former levels inside each current tier so the premium keeps the
    # original progression (9 < 10 < 11 < 12 in tier 6, etc.).
    by_tier: dict[int, list[int]] = {}
    for entry, former_level in variants:
        by_tier.setdefault(entry["level"], []).append(former_level)
    rank = {
        (tier, level): index
        for tier, levels in by_tier.items()
        for index, level in enumerate(sorted(set(levels)))
    }

    changed = 0
    for entry, former_level in variants:
        base = base_set_for(sets, entry["level"], entry["weightClass"])
        if base is None:
            print(f"skip {entry['id']}: no base set for tier {entry['level']}")
            continue
        base_torso = max(
            (items[item_id]["armor"].get("torso", 0) for item_id in base["items"]),
            default=0,
        )
        current_torso = max(
            (items[item_id]["armor"].get("torso", 0) for item_id in entry["items"]),
            default=0,
        )
        if base_torso <= 0 or current_torso <= 0:
            continue
        factor = 1 + rank[(entry["level"], former_level)] * PREMIIUM_PER_LEVEL
        target_torso = round(base_torso * factor)
        scale = target_torso / current_torso
        if abs(scale - 1) < 0.005:
            continue
        for item_id in entry["items"]:
            item = items[item_id]
            item["armor"] = {
                zone: round(value * scale) if value else 0
                for zone, value in item["armor"].items()
            }
        changed += 1
        print(
            f"{entry['id']}: torso {current_torso} -> "
            f"{max(items[i]['armor'].get('torso', 0) for i in entry['items'])} "
            f"(base {base['id']} {base_torso}, +{round((factor - 1) * 100)}%)"
        )

    save("items.json", items_file)
    print(f"normalized {changed} variant sets")


if __name__ == "__main__":
    main()
