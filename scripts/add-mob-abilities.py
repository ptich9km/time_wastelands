#!/usr/bin/env python3
"""v1.05: give every high-level (level >= 9) mob a telegraphed ability.

Idempotent: replaces the `abilities` array for the listed mob ids and ensures
the shared RU/EN ability keys exist. All abilities use the existing mob-kind
machine (slam / aimed_shot / spore_cloud / heal_allies / rally_allies); pounce
is a short-radius slam and howl is rally_allies with a wolf-flavoured name.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MOBS = ROOT / "data" / "mobs.json"
RU = ROOT / "data" / "i18n" / "ru.json"
EN = ROOT / "data" / "i18n" / "en.json"

EXTRA_KEYS = {
    "ability.mob.howl.name": ("Вой стаи", "Pack howl"),
    "ability.mob.howl.desc": (
        "Собирает стаю: +{bonus} AP союзникам в области на следующий ход.",
        "Rallies the pack: +{bonus} AP to allies in the area next turn.",
    ),
    "ability.mob.pounce.name": ("Прыжок", "Pounce"),
    "ability.mob.pounce.desc": (
        "Готовится к прыжку с кровотечением; отойдите с отмеченной клетки.",
        "Winds up a bleeding leap; step off the marked hex.",
    ),
}


def ability(
    aid: str,
    kind: str,
    *,
    name: str | None = None,
    ap: int = 8,
    rng: int = 2,
    radius: int = 0,
    cd: int = 3,
    dmg: float = 1.0,
    below: int = 100,
    phase: int = 0,
    heal: int = 0,
    ap_bonus: int = 0,
    buff_ttl: int = 2,
    effect: dict | None = None,
) -> dict:
    key = name or aid
    out: dict = {
        "id": aid,
        "nameKey": f"ability.mob.{key}.name",
        "descriptionKey": f"ability.mob.{key}.desc",
        "kind": kind,
        "apCost": ap,
        "range": rng,
        "cooldown": cd,
        "damageMult": dmg,
        "radius": radius,
        "telegraph": True,
        "belowHpPct": below,
        "phase": phase,
    }
    if kind == "heal_allies":
        out["heal"] = heal
    if kind == "rally_allies":
        out["apBonus"] = ap_bonus
        out["buffTtl"] = buff_ttl
    if effect:
        out["effect"] = effect
    return out


def poison(ttl: int) -> dict:
    return {"kind": "poison", "ttlRounds": ttl}


def bleed(ttl: int) -> dict:
    return {"kind": "bleed", "ttlRounds": ttl}


ABILITIES: dict[str, list[dict]] = {
    "bandit_veteran": [ability("aimed_shot", "aimed_shot", rng=5, cd=2, dmg=1.4)],
    "bandit_marksman": [ability("aimed_shot", "aimed_shot", rng=5, cd=2, dmg=1.5)],
    "spore_horror": [
        ability("spore_cloud", "spore_cloud", rng=3, radius=1, cd=3, dmg=0.9, below=70, effect=poison(3)),
    ],
    "dire_wolf": [
        ability("howl", "rally_allies", ap=6, rng=1, radius=3, cd=4, ap_bonus=2, buff_ttl=2),
    ],
    "robot_guardian": [
        ability("slam", "slam", rng=2, radius=1, cd=3, dmg=1.25, below=70, effect=bleed(2)),
    ],
    "spore_reaper": [
        ability("spore_cloud", "spore_cloud", rng=4, radius=1, cd=3, dmg=0.9, effect=poison(3)),
    ],
    "mutant_wolf": [
        ability("howl", "rally_allies", ap=6, rng=1, radius=3, cd=4, ap_bonus=2, buff_ttl=2),
    ],
    "bandit_warlord": [
        ability("warcry", "rally_allies", ap=6, rng=1, radius=3, cd=3, ap_bonus=3, buff_ttl=2),
        ability("aimed_shot", "aimed_shot", rng=5, cd=2, dmg=1.6, below=55, phase=2),
    ],
    "robot_war_machine": [
        ability("slam", "slam", rng=2, radius=1, cd=3, dmg=1.35, below=60, effect=bleed(2)),
    ],
    "bear_alpha": [
        ability("slam", "slam", rng=1, radius=0, cd=3, dmg=1.4, below=60, effect=bleed(3)),
    ],
    "spore_colossus": [
        ability("spore_cloud", "spore_cloud", rng=3, radius=1, cd=3, dmg=0.9, effect=poison(3)),
        ability("slam", "slam", rng=2, radius=1, cd=3, dmg=1.25, below=55, effect=bleed(2)),
    ],
    "bandit_overlord": [
        ability("warcry", "rally_allies", ap=6, rng=1, radius=3, cd=3, ap_bonus=3, buff_ttl=2),
        ability("aimed_shot", "aimed_shot", rng=6, cd=2, dmg=1.6, below=55, phase=2),
    ],
    "robot_titan": [
        ability("slam", "slam", rng=2, radius=1, cd=3, dmg=1.5, below=60, phase=2, effect=bleed(2)),
    ],
    "dire_alpha": [
        ability("howl", "rally_allies", ap=6, rng=1, radius=3, cd=4, ap_bonus=2, buff_ttl=2),
        ability("slam", "slam", rng=2, radius=0, cd=3, dmg=1.4, below=70, effect=bleed(2)),
    ],
    "spore_leviathan": [
        ability("spore_cloud", "spore_cloud", rng=4, radius=1, cd=3, dmg=0.9, effect=poison(3)),
        ability("spore_burst", "spore_cloud", rng=5, radius=2, cd=4, dmg=1.2, below=55, phase=2, effect=poison(3)),
    ],
    "bandit_apex": [
        ability("warcry", "rally_allies", ap=6, rng=1, radius=3, cd=3, ap_bonus=3, buff_ttl=2),
        ability("aimed_shot", "aimed_shot", rng=6, cd=2, dmg=1.7, below=55, phase=2),
    ],
    "robot_annihilator": [
        ability("slam", "slam", rng=2, radius=1, cd=3, dmg=1.5, below=60, phase=2, effect=bleed(2)),
        ability("aimed_shot", "aimed_shot", rng=6, cd=3, dmg=1.4),
    ],
    "spore_god": [
        ability("spore_cloud", "spore_cloud", rng=4, radius=1, cd=3, dmg=0.9, effect=poison(3)),
        ability("spore_mend", "heal_allies", rng=6, radius=2, cd=3, heal=18),
        ability("spore_burst", "spore_cloud", rng=5, radius=2, cd=4, dmg=1.25, below=55, phase=2, effect=poison(4)),
    ],
    "cinder_dog": [
        ability("pounce", "slam", rng=2, radius=0, cd=3, dmg=1.25, below=70, effect=bleed(2)),
    ],
    "steel_ripper": [
        ability("slam", "slam", rng=2, radius=1, cd=3, dmg=1.35, below=70, effect=bleed(2)),
    ],
    "spore_stalker": [
        ability("aimed_shot", "aimed_shot", rng=5, cd=2, dmg=1.45),
        ability("spore_cloud", "spore_cloud", rng=4, radius=1, cd=3, dmg=0.8, below=70, effect=poison(3)),
    ],
    "rust_titan": [
        ability("slam", "slam", rng=2, radius=1, cd=3, dmg=1.5, below=60, effect=bleed(2)),
        ability("aimed_shot", "aimed_shot", rng=4, cd=3, dmg=1.4),
    ],
    "plague_wraith": [
        ability("spore_cloud", "spore_cloud", rng=4, radius=1, cd=3, dmg=1.0, effect=poison(3)),
        ability("aimed_shot", "aimed_shot", rng=5, cd=2, dmg=1.4, below=60),
    ],
}


def main() -> None:
    data = json.loads(MOBS.read_text(encoding="utf-8"))
    found: set[str] = set()
    for mob in data["mobs"]:
        entries = ABILITIES.get(mob["id"])
        if entries is None:
            continue
        found.add(mob["id"])
        mob["abilities"] = entries
    missing = sorted(set(ABILITIES) - found)
    if missing:
        raise SystemExit(f"mob ids not found: {missing}")
    MOBS.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    for path, idx in ((RU, 0), (EN, 1)):
        dict_data = json.loads(path.read_text(encoding="utf-8"))
        for key, values in EXTRA_KEYS.items():
            dict_data[key] = values[idx]
        path.write_text(json.dumps(dict_data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"abilities updated for {len(found)} high-level mobs")


if __name__ == "__main__":
    main()
