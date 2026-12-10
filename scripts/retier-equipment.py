#!/usr/bin/env python3
"""v0.28: stretch armour and weapons over the 22 character levels.

The game ships 8 equipment tiers (armour sets 1-8, weapon levels 1-8) plus the
imported high-level content that used to occupy levels 9-21. This script folds
the imported content into tiers 6-8 and decouples two meanings that used to be
the same number:

  * `item.level`  -> the TIER (1..8): shop bands, assortment, drop pools;
  * `item.requirements.level` -> the CHARACTER level needed to wear the item.

Armour (class-staggered, 3 character levels per tier after the first):

    tier  1: light 1,  medium 1,  heavy 1     (nobody starts naked)
    tier  t: light 3t-4, medium 3t-3, heavy 3t-2   -> tier 8 = 20/21/22

Weapons use a per-category ladder instead of one shared curve, so pistols end
at character level 6 while rifles run to 22:

    light   (pistols):  1  2  3  3  4  5  5  6
    medium  (rifles):   1  4  7 10 13 16 19 22
    heavy   (mg):       6  8 10 12 14 16 19 22
    sniper:             4  6  9 11 14 16 19 22
    energy/plasma:      6  8 11 13 15 17 20 22
    melee:              1  4  7 10 13 16 19 22
    flare:              3  5  7  9 11 13 15 17

Improvised prehistoric weapons stay at character level 1: the tutorial quest
hands out their recipes before level 2.

The script is idempotent: tiers 1-8 already inside range are left alone, the
character gates are recomputed from the tier, and the imported 9-21 band is
mapped once (9-12 -> 6, 13-16 -> 7, 17-21 -> 8).

Run:  python3 scripts/retier-equipment.py
      python3 scripts/normalize-variant-armor.py
The second script is mandatory after folding imported levels: the variant
armour was generated on the 9-21 curve and must be rescaled to the new tiers.
"""

import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"

ARMOR_LADDER = {
    "light": lambda tier: 1 if tier == 1 else 3 * tier - 4,
    "medium": lambda tier: 1 if tier == 1 else 3 * tier - 3,
    "heavy": lambda tier: 1 if tier == 1 else 3 * tier - 2,
}

WEAPON_LADDER = {
    "light": [1, 2, 3, 3, 4, 5, 5, 6],
    "medium": [1, 4, 7, 10, 13, 16, 19, 22],
    "heavy": [6, 8, 10, 12, 14, 16, 19, 22],
    "sniper": [4, 6, 9, 11, 14, 16, 19, 22],
    "energy": [6, 8, 11, 13, 15, 17, 20, 22],
    "melee": [1, 4, 7, 10, 13, 16, 19, 22],
    "flare": [3, 5, 7, 9, 11, 13, 15, 17],
}
DEFAULT_WEAPON_LADDER = WEAPON_LADDER["medium"]

# Imported TZ pistols keep their late-game TZ level. The light ladder ends at
# character level 6 for ordinary pistols; a 44-70 damage imported pistol at
# level 5 would trivialise the whole mid-game.
WEAPON_GATE_OVERRIDES = {
    "tz_l15_praetorian_lw_7": 19,
    "tz_l20_wasp": 22,
}


def import_band(level: int) -> int:
    """Imported 9-21 content is compressed into tiers 6-8."""
    if level <= 8:
        return level
    if level <= 12:
        return 6
    if level <= 16:
        return 7
    return 8


def load(name: str) -> dict:
    with (DATA / name).open(encoding="utf-8") as handle:
        return json.load(handle)


def save(name: str, payload: dict) -> None:
    with (DATA / name).open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")


def main() -> None:
    sets_file = load("armor-sets.json")
    items_file = load("items.json")
    recipes_file = load("recipes.json")
    items = {item["id"]: item for item in items_file["items"]}

    # 1. Armour sets: fold imported tiers and store the class gate on the set.
    for entry in sets_file["sets"]:
        entry["level"] = import_band(entry["level"])
        gate = ARMOR_LADDER[entry["weightClass"]](entry["level"])
        for item_id in entry["items"]:
            item = items[item_id]
            item["level"] = entry["level"]
            item["requirements"]["level"] = gate

    # 2. Weapons: fold imported tiers, then apply the category ladder.
    weapon_changed = 0
    for item in items_file["items"]:
        if item["type"] != "weapon":
            continue
        tier = import_band(item.get("level", 1))
        item["level"] = tier
        if "prehistoric" in (item.get("tags") or []):
            item["requirements"]["level"] = 1
            continue
        ladder = WEAPON_LADDER.get(item.get("weaponCategory"), DEFAULT_WEAPON_LADDER)
        item["requirements"]["level"] = WEAPON_GATE_OVERRIDES.get(
            item["id"], ladder[min(8, max(1, tier)) - 1]
        )
        weapon_changed += 1

    # 3. Recipes follow the item gate: craft exactly when you can wear it.
    #    Uniques and consumables keep their own requirement.
    recipe_changed = 0
    for recipe in recipes_file["recipes"]:
        output = items[recipe["output"]["itemId"]]
        if output["type"] == "armor" and output.get("setId"):
            recipe["requirements"]["level"] = output["requirements"]["level"]
            recipe_changed += 1
        elif output["type"] == "weapon" and "prehistoric" not in (output.get("tags") or []):
            recipe["requirements"]["level"] = output["requirements"]["level"]
            recipe_changed += 1

    # 4. One-use recipe scrolls carry the (now character-level) recipe gate,
    #    which is what the drop pool sorts by.
    recipes = {recipe["id"]: recipe for recipe in recipes_file["recipes"]}
    scroll_changed = 0
    for item in items_file["items"]:
        if item["type"] != "recipe":
            continue
        recipe = recipes.get(item["recipeId"])
        if not recipe:
            continue
        item["requirements"] = {"level": recipe["requirements"]["level"]}
        scroll_changed += 1

    save("armor-sets.json", sets_file)
    save("items.json", items_file)
    save("recipes.json", recipes_file)

    tiers = {}
    for entry in sets_file["sets"]:
        tiers.setdefault(entry["level"], {}).setdefault(entry["weightClass"], 0)
        tiers[entry["level"]][entry["weightClass"]] += 1
    print("armour sets per tier:", {k: tiers[k] for k in sorted(tiers)})
    print("weapons re-gated:", weapon_changed)
    print("recipes re-levelled:", recipe_changed, "scrolls:", scroll_changed)


if __name__ == "__main__":
    main()
