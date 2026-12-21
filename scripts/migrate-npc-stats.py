#!/usr/bin/env python3
"""Migrate data/mobs.json to the player stat-derived formula.

HP is preserved exactly: hp = calcHpMax(end) + hpBonus, where
calcHpMax(end) = 50 + 5*end. END is selected by level band and combat role
(boss/brute/fragile/normal); all other stats stay as authored.

Run once (idempotent):
    python3 scripts/migrate-npc-stats.py
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"


def role_for(mob: dict) -> str:
    tags = mob.get("tags", [])
    if "boss_candidate" in tags:
        return "boss"
    if mob.get("ai") == "brute":
        return "brute"
    if mob.get("ai") == "pack":
        return "fragile"
    return "normal"


def end_for(level: int, role: str) -> int:
    if level <= 2:
        end = 1
    elif level <= 5:
        end = 2
    elif level <= 8:
        end = 3
    elif level <= 12:
        end = 4
    elif level <= 17:
        end = 5
    elif level <= 22:
        end = 6
    else:
        end = 7
    if role in ("boss", "brute"):
        end += 1
    elif role == "fragile":
        end -= 1
    return max(1, min(8, end))


def main() -> None:
    path = DATA / "mobs.json"
    doc = json.loads(path.read_text(encoding="utf-8"))
    for mob in doc["mobs"]:
        end = end_for(int(mob["level"]), role_for(mob))
        mob["stats"]["end"] = end
        mob["hpBonus"] = int(mob["hp"]) - (50 + 5 * end)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"migrated {len(doc['mobs'])} mobs")


if __name__ == "__main__":
    main()
