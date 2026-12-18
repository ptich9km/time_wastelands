#!/usr/bin/env python3
"""v1.03 balance sprint: one-shot, idempotent data pass.

- Gauss rifles: undo the v0.99 x2 spike while keeping charged damage above
  ordinary sniper rifles (uncharged shots stay at 0.5x in the engine).
- Light pistols: raise per-shot damage so the class keeps pace with burst
  firearms at 8 AP per shot.
- Machine guns: bring per-shot damage down so heavy MGs stop beating every
  medium firearm of the next two tiers.
- Late medium rifles: close the tier 7-8 dip after the v0.99 pass.
- Energy line: smooth tier 7-8 (marksman, plasma pistol, cannon, fusion lance).
- Starter shotguns: trim the tier-1 outlier.
- World spawn tables: every location only spawns mobs inside its levelRange.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# weapon id -> (damage.min, damage.max)
WEAPON_DAMAGE = {
    # Gauss (balance sprint: was 44/64 .. 110/160)
    "gauss_scout": (28, 40),
    "gauss_rifle": (34, 48),
    "gauss_marksman": (40, 56),
    "gauss_magnum": (46, 64),
    "gauss_annihilator": (52, 74),
    # Light pistols
    "nagant_1895": (9, 13),
    "m1911a1": (10, 14),
    "luger_p08": (10, 14),
    "type54": (10, 14),
    "bone_pistol": (12, 16),
    "tt_pistol": (11, 16),
    "m9": (11, 16),
    "p38": (11, 16),
    "type59": (10, 14),
    "army_pistol": (12, 16),
    "pm_pistol": (12, 16),
    "psm_pistol": (8, 12),
    "aps_pistol": (9, 11),
    "m17": (13, 17),
    "m45a1": (14, 18),
    "ppk": (10, 14),
    "type64_pistol": (9, 13),
    "type77": (14, 18),
    "gsh18": (15, 21),
    "pya": (15, 21),
    "sw_model10": (13, 19),
    "cz75": (15, 21),
    "qsz92": (13, 19),
    "hi_power": (15, 21),
    "lebedev_pl15": (18, 24),
    "colt_python": (20, 26),
    "desert_eagle": (26, 34),
    "glock17": (18, 24),
    "m92fs": (19, 25),
    "qsz92g": (18, 24),
    "type80": (18, 24),
    "mk23": (22, 28),
    "p226": (22, 28),
    "np22": (21, 27),
    # Machine guns (heavy)
    "machine_gun": (7, 11),
    "minigun": (9, 13),
    "rpk": (12, 18),
    "bar": (12, 16),
    "mg42": (12, 16),
    "type53": (11, 16),
    "pkm": (13, 17),
    "m60": (13, 17),
    "m249": (11, 17),
    "mg3": (13, 17),
    "fn_mag": (13, 17),
    "type56_lmg": (12, 17),
    "type67": (13, 17),
    "pecheneg": (14, 19),
    "m240": (14, 19),
    "minimi": (12, 18),
    "type80_mg": (14, 19),
    "kord": (19, 27),
    "nsv": (19, 27),
    "m2": (20, 28),
    "ameli": (14, 21),
    "qjy88": (14, 21),
    # Medium tier 7-8 dip
    "an94": (13, 17),
    "aek971": (13, 17),
    "ak12": (13, 17),
    "mk12": (18, 22),
    "acr": (14, 18),
    "sg550": (14, 18),
    "hk416": (14, 18),
    "qbz03": (14, 18),
    "qbz191": (14, 18),
    "a545": (14, 17),
    "m14_ebr": (22, 24),
    "bren2": (15, 19),
    "type97": (14, 18),
    # Energy
    "energy_pistol": (18, 24),
    "plasma_carbine": (17, 23),
    "energy_rifle": (23, 27),
    "plasma_repeater": (18, 22),
    "energy_marksman": (40, 52),
    "plasma_pistol": (32, 44),
    "plasma_cannon": (38, 50),
    "fusion_lance": (62, 82),
    # Starter shotguns
    "toz34": (11, 18),
    "model1897": (11, 18),
    "auto5": (11, 18),
    "norinco982": (11, 18),
    # Early light: aps_pistol burst of 3 is already strong; keep it bounded
}


def apply_damage(items_path: Path) -> int:
    data = json.loads(items_path.read_text(encoding="utf-8"))
    changed = 0
    seen: set[str] = set()
    for item in data["items"]:
        target = WEAPON_DAMAGE.get(item["id"])
        if target is None:
            continue
        seen.add(item["id"])
        dmg = item.get("damage")
        if not isinstance(dmg, dict):
            continue
        if (dmg.get("min"), dmg.get("max")) == target:
            continue
        dmg["min"], dmg["max"] = target
        changed += 1
    missing = sorted(set(WEAPON_DAMAGE) - seen)
    if missing:
        raise SystemExit(f"weapons not found: {missing}")
    items_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return changed


def entry(mob_id: str, weight: int, mn: int = 1, mx: int = 1) -> dict:
    return {"mobId": mob_id, "weight": weight, "min": mn, "max": mx}


# Replacement spawn tables for locations that used to roll mobs outside their
# declared levelRange (the 16 validator warnings). Every mob below is inside
# the location's [min, max] band.
SPAWN_REPLACEMENTS = {
    "pine_guard": [entry("rat_elder", 100, 0, 1)],
    "pine_forest": [entry("rot_walker", 50), entry("spore_wolf", 50, 0, 2)],
    "quiet_domes": [
        entry("rot_walker", 50),
        entry("gray_widow", 30, 1, 2),
        entry("cultist", 20),
    ],
    "rotten_hollow": [
        entry("gray_widow", 50, 1, 2),
        entry("rot_walker", 30),
        entry("cave_bat", 20, 1, 2),
    ],
    "mine_entrance": [
        entry("spore_youth", 40),
        entry("rat_elder", 40),
        entry("gray_widow", 20, 1, 2),
    ],
    "ash_fields": [entry("ash_dog", 60, 2, 3), entry("bandit_scout", 40, 1, 2)],
    "rusty_factory": [
        entry("marauder", 30, 1, 2),
        entry("cultist", 20),
        entry("bandit_brute", 20),
        entry("robot_arduino", 30, 1, 2),
        entry("robot_repka_pi", 25, 1, 2),
        entry("robot_stm32", 22),
    ],
    "old_hospital": [
        entry("spore_shooter", 30, 1, 2),
        entry("spore_priest", 30),
        entry("spore_shaman", 20),
        entry("spore_brute", 20),
    ],
    "coal_pit": [
        entry("gray_widow", 30),
        entry("spore_wolf", 30),
        entry("cave_bat", 25, 2, 2),
        entry("plague_hound", 15),
    ],
    "south_road": [
        entry("bandit_brute", 35),
        entry("marauder", 35, 1, 2),
        entry("rot_walker", 30, 1, 2),
    ],
    "hunter_camp": [
        entry("rat_elder", 40),
        entry("cave_bat", 30),
        entry("spore_wolf", 30, 1, 2),
    ],
    "caravan_stop": [entry("pipe_rat", 100, 1, 2)],
    "dead_facility": [
        entry("spore_reaper", 35),
        entry("mutant_wolf", 30),
        entry("bandit_warlord", 15),
        entry("robot_war_machine", 10),
        entry("spore_colossus", 10),
    ],
}


def apply_world_spawns(world_path: Path, mobs_path: Path) -> int:
    world = json.loads(world_path.read_text(encoding="utf-8"))
    mobs = {m["id"]: m for m in json.loads(mobs_path.read_text(encoding="utf-8"))["mobs"]}
    changed = 0
    for loc in world["locations"]:
        low, high = loc["levelRange"]
        replacement = SPAWN_REPLACEMENTS.get(loc["id"])
        if replacement is not None:
            if loc.get("spawnTable") != replacement:
                loc["spawnTable"] = replacement
                changed += 1
            for row in replacement:
                mob = mobs.get(row["mobId"])
                if not mob:
                    raise SystemExit(f"{loc['id']}: unknown mob {row['mobId']}")
                if not (low <= mob["level"] <= high):
                    raise SystemExit(
                        f"{loc['id']}: {row['mobId']} lvl {mob['level']} outside [{low},{high}]"
                    )
            continue
        table = loc.get("spawnTable") or []
        kept = []
        for row in table:
            mob = mobs.get(row["mobId"])
            if mob and low <= mob["level"] <= high:
                kept.append(row)
            else:
                changed += 1
        if kept != table:
            loc["spawnTable"] = kept
    world_path.write_text(json.dumps(world, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return changed


def main() -> None:
    changed = apply_damage(ROOT / "data" / "items.json")
    print(f"weapon damage rows updated: {changed}")
    spawns = apply_world_spawns(ROOT / "data" / "world.json", ROOT / "data" / "mobs.json")
    print(f"out-of-range spawn entries removed: {spawns}")


if __name__ == "__main__":
    main()
