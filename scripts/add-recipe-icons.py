#!/usr/bin/env python3
"""v0.36: give every one-use recipe scroll an inventory icon.

All 220 `type: "recipe"` items used the 📜 emoji fallback. Four shared icons
cover them: faction blueprints get the sealed canvas roll, the rest map by
rarity to the parchment scrolls.
"""

import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
ICON = {
    "uncommon": "/assets/icons/loot/scroll_uncommon.png",
    "rare": "/assets/icons/loot/scroll_rare.png",
    "epic": "/assets/icons/loot/scroll_epic.png",
}
BLUEPRINT = "/assets/icons/loot/scroll_blueprint.png"


def main():
    path = DATA / "items.json"
    payload = json.loads(path.read_text(encoding="utf-8"))
    changed = 0
    for item in payload["items"]:
        if item["type"] != "recipe":
            continue
        faction = any(tag.startswith("faction:") for tag in item.get("tags") or [])
        target = BLUEPRINT if faction else ICON.get(item.get("rarity", "uncommon"), ICON["uncommon"])
        if item.get("iconImage") != target:
            item["iconImage"] = target
            changed += 1
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("recipe icons set:", changed)


if __name__ == "__main__":
    main()
