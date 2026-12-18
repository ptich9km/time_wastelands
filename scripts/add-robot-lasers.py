#!/usr/bin/env python3
"""v1.07: give every robot mob the telegraphed laser + short-beam mechanic.

Idempotent: replaces any existing `laser` ability on robot-tagged mobs with the
current per-chassis profile and keeps other abilities untouched.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# Chassis profiles from art_extraction/22-robot-race.md section 8.
PROFILES: dict[str, dict] = {
    "robot_arduino": {"range": 5, "shortRange": 2, "damageMult": 0.9, "shortDamageMult": 0.55, "cooldown": 2, "width": 0, "chargeRounds": 1, "pierce": False, "markTarget": False},
    "robot_stm32": {"range": 6, "shortRange": 3, "damageMult": 0.85, "shortDamageMult": 0.5, "cooldown": 3, "width": 0, "chargeRounds": 1, "pierce": True, "markTarget": False},
    "robot_repka_pi": {"range": 4, "shortRange": 2, "damageMult": 0.8, "shortDamageMult": 0.55, "cooldown": 2, "width": 1, "chargeRounds": 1, "pierce": False, "markTarget": False},
    "robot_orange_pi": {"range": 6, "shortRange": 4, "damageMult": 0.65, "shortDamageMult": 0.5, "cooldown": 3, "width": 0, "chargeRounds": 1, "pierce": False, "markTarget": True},
    "robot_raspberry_pi": {"range": 8, "shortRange": 3, "damageMult": 1.0, "shortDamageMult": 0.5, "cooldown": 4, "width": 0, "chargeRounds": 1, "pierce": False, "markTarget": False},
    "robot_integral": {"range": 5, "shortRange": 3, "damageMult": 1.05, "shortDamageMult": 0.55, "cooldown": 4, "width": 1, "chargeRounds": 2, "pierce": False, "markTarget": False},
    "robot_guardian": {"range": 6, "shortRange": 3, "damageMult": 1.0, "shortDamageMult": 0.5, "cooldown": 4, "width": 1, "chargeRounds": 2, "pierce": False, "markTarget": False},
    "robot_war_machine": {"range": 6, "shortRange": 3, "damageMult": 1.05, "shortDamageMult": 0.5, "cooldown": 4, "width": 1, "chargeRounds": 2, "pierce": False, "markTarget": False},
    "robot_titan": {"range": 7, "shortRange": 3, "damageMult": 1.1, "shortDamageMult": 0.5, "cooldown": 4, "width": 1, "chargeRounds": 2, "pierce": False, "markTarget": False},
    "robot_annihilator": {"range": 7, "shortRange": 4, "damageMult": 1.1, "shortDamageMult": 0.5, "cooldown": 4, "width": 0, "chargeRounds": 1, "pierce": True, "markTarget": False},
}

# Reserve species that are also machines reuse a compact profile.
DEFAULT_PROFILE = {"range": 5, "shortRange": 3, "damageMult": 0.85, "shortDamageMult": 0.5, "cooldown": 3, "width": 0, "chargeRounds": 1, "pierce": False, "markTarget": False}

I18N = {
    "ru": {
        "ability.mob.laser.name": "Лазерное целеуказание",
        "ability.mob.laser.desc": "Чертит луч по линии и бьёт по всем на ней в конце следующего хода. Уйдите с линии или сломайте обзор; пока луч остывает, робот стреляет коротким выстрелом.",
    },
    "en": {
        "ability.mob.laser.name": "Laser lock",
        "ability.mob.laser.desc": "Draws a beam line and fires at everyone on it at the end of the next turn. Step off the line or break line of sight; while the beam cools down the robot fires a short direct shot.",
    },
}


def main() -> None:
    path = ROOT / "data" / "mobs.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    changed = 0
    for mob in data["mobs"]:
        if "robot" not in mob.get("tags", []):
            continue
        profile = PROFILES.get(mob["id"], DEFAULT_PROFILE)
        existing = [a for a in mob.get("abilities", []) if a.get("kind") != "laser"]
        laser = {
            "id": "laser",
            "nameKey": "ability.mob.laser.name",
            "descriptionKey": "ability.mob.laser.desc",
            "kind": "laser",
            "apCost": 8,
            "range": profile["range"],
            "cooldown": profile["cooldown"],
            "damageMult": profile["damageMult"],
            "radius": 0,
            "telegraph": True,
            "belowHpPct": 100,
            "phase": 0,
            "shortRange": profile["shortRange"],
            "shortDamageMult": profile["shortDamageMult"],
            "width": profile["width"],
            "chargeRounds": profile["chargeRounds"],
            "pierce": profile["pierce"],
            "markTarget": profile["markTarget"],
        }
        mob["abilities"] = [*existing, laser]
        changed += 1
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"robot laser abilities updated: {changed}")

    for lang, keys in I18N.items():
        ipath = ROOT / "data" / "i18n" / f"{lang}.json"
        raw = json.loads(ipath.read_text(encoding="utf-8"))
        dict_ = raw.get("dict", raw)
        for key, value in keys.items():
            dict_[key] = value
        ipath.write_text(json.dumps(raw, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
