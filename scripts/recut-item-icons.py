#!/usr/bin/env python3
"""Bigger equipment icons: re-cut the weapon atlases at 96x96, upscale the rest.

The gear screen renders weapon/armor art into 96 px doll slots and 88 px
inventory cells, while every icon on disk was cut at 32x32. That is a 2.4-3x
upscale in the browser and it shows.

This script rebuilds `client/assets/icons/equipment/` at 96x96:

  * weapons whose source atlas still exists in `import/` are genuinely re-cut
    (the faction firearm sheets are 2048x2048 with ~341 px cells, so 96 px is a
    downscale — real detail, not interpolation);
  * armour (`armor_l1..l8_v0.3.0.png`), launchers (`atlas_launchers_*`),
    Gauss (`atlas_gauss.png`), backpacks (`atlas_backpacks.png`), prehistoric
    weapons and the four resource icons are re-cut too when those sheets are in
    `import/`. The sheets are present on the work PC; the home PC had deleted
    them, which is why doc 39 still lists those groups as upscales.
  * anything without a source sheet (the 24 remaining loot icons such as
    medkit, bandage, stims, army tags, pelts) is upscaled 32 -> 96 with Lanczos
    + a light unsharp pass. That does not invent detail; it only keeps the
    bigger slot from re-interpolating in the browser.

The pass is idempotent: an icon already at the target size is left alone, so
re-running after restoring a source sheet only touches that sheet's names. The
recipe-scroll sheet is one row of four figures, so it is cut with `cut --panels
4`, not `cut-grid`.

Usage:
    py -3 scripts/recut-item-icons.py --report
    py -3 scripts/recut-item-icons.py --dry-run
    py -3 scripts/recut-item-icons.py --only armor                       # upscales only
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
IMPORT = ROOT / "import"
OUT = ROOT / "client" / "assets" / "icons" / "equipment"
LOOT = ROOT / "client" / "assets" / "icons" / "loot"
CUTTER = ROOT / "art_extraction" / "tools" / "sprite_tools.py"
THICKEN = ROOT / "art_extraction" / "tools" / "thicken_icons.py"

CANVAS = 96
FIGURE_H = 88
MAX_ASPECT = 1.6

# Atlases whose sprites contain opaque violet/plasma cores. A full --despill
# pass punches holes through those cores, so only the semi-transparent fringe
# may be cleared.
FRINGE_DESPILL = {"energy/plasma"}

# The five 6x6 faction firearm sheets, in the order documented in
# art_extraction/07, 09, 10 and 11.
SOVIET = (
    "nagant_1895,tt_pistol,pm_pistol,aps_pistol,psm_pistol,gsh18,pya,lebedev_pl15,"
    "ppsh41,pps43,bizon,pp2000,sr2m,ak47,akm,ak74,aks74u,sks,svt40,an94,aek971,ak12,"
    "a545,mosin,svd,svds,vss,osv96,rpk,pkm,pecheneg,kord,nsv,toz34,saiga12,vepr12"
)
USA = (
    "m1911a1,m9,m17,m45a1,sw_model10,colt_python,desert_eagle,mk23,thompson,m3_grease,"
    "mac10,ro635,vector,m1_garand,m1_carbine,m14,m16a1,m16a4,m4a1,mk18,mk12,acr,"
    "m14_ebr,m1903a4,m21,m24,m110,m82a1,bar,m60,m249,m240,m2,model1897,remington870,"
    "mossberg590"
)
EUROPE = (
    "luger_p08,p38,ppk,hi_power,cz75,glock17,m92fs,p226,mp40,sten,mp5,scorpion_evo,p90,"
    "kar98k,lee_enfield,stg44,fn_fal,g3,famas,aug,sg550,hk416,bren2,lee_enfield_t,fr_f2,"
    "psg1,trg42,awm,mg42,mg3,fn_mag,minimi,ameli,auto5,spas12,m4_benelli"
)
CHINA = (
    "type54,type59,type64_pistol,type77,qsz92,qsz92g,type80,np22,type64_smg,type79_smg,"
    "type85_smg,type05,csls2,type56,type56_1,type56_2,type63,type81,qbz95,qbz95_1,qbz03,"
    "qbz191,type97,type79_sniper,type85_sniper,qbu88,qbu10,cslr4,type53,type56_lmg,type67,"
    "type80_mg,qjy88,norinco982,hp9,type97_2"
)

# name of the sheet -> (file, cols, rows, every panel name in reading order,
#                         names this pass writes into the game)
ATLASES = [
    ("soviet firearms", "firearms_icons_v0.3.0.png", 6, 6, SOVIET, SOVIET),
    ("usa firearms", "firearms_icons_us_v0.3.0.png", 6, 6, USA, USA),
    ("europe firearms", "firearms_icons_eu_v0.3.0.png", 6, 6, EUROPE, EUROPE),
    ("china firearms", "firearms_icons_cn_v0.3.0.png", 6, 6, CHINA, CHINA),
    (
        "energy/plasma",
        "atlas_energy_plasma.png",
        4,
        4,
        "energy_pistol,plasma_carbine,energy_rifle,plasma_repeater,energy_marksman,"
        "plasma_cannon,fusion_lance,plasma_pistol",
        "energy_pistol,plasma_carbine,energy_rifle,plasma_repeater,energy_marksman,"
        "plasma_cannon,fusion_lance,plasma_pistol",
    ),
    (
        "gauss",
        "atlas_gauss_heavy.png",
        4,
        4,
        "gauss_scout,gauss_rifle,gauss_marksman,gauss_annihilator",
        "gauss_scout,gauss_rifle,gauss_marksman,gauss_annihilator",
    ),
    (
        "flare guns",
        "atlas_flare_guns.png",
        4,
        3,
        "flare_pistol,signal_pistol,naval_flare_launcher,compact_flare_gun,"
        "survival_flare_gun,double_flare_pistol,ammo_flare",
        "flare_pistol,ammo_flare",
    ),
    (
        "throwing weapons",
        "atlas_throwing_weapons.png",
        5,
        5,
        "grenade_f1,grenade_rgd5,grenade_rgo,grenade_rgn,grenade_m67,grenade_stick,"
        "molotov,smoke_grenade,flashbang,throwing_knife,"
        "reserve_hatchet,reserve_fire_axe,reserve_spore_pod,reserve_chem_grenade,"
        "reserve_incendiary,"
        "reserve_pipe_bomb,reserve_cluster_bomb,reserve_tech_grenade,"
        "reserve_red_canister,reserve_purple_canister,"
        "reserve_shuriken,ammo_rocket,reserve_spear,reserve_bolas,reserve_satchel",
        "grenade_f1,molotov,smoke_grenade,flashbang,throwing_knife,ammo_rocket",
    ),
    (
        # art_extraction/05 section 9: 20 craft-item icons, 4x5. Panel 4 is the
        # old plasma pistol, superseded by the energy/plasma sheet.
        "loot and craft items",
        "game_item_icons_2048x2560.png",
        4,
        5,
        "combat_shotgun,assault_rifle,hunting_rifle,plasma_pistol,"
        "minigun,katana,combat_helmet,reinforced_pants,"
        "titan_armor,stalker_cloak,large_medkit,super_stimpack,"
        "universal_antidote,ammo_energy,ammo_ap,electronics,"
        "chemicals,rare_crystal,energy_cell,combat_stim",
        "combat_shotgun,assault_rifle,hunting_rifle,"
        "minigun,katana,combat_helmet,reinforced_pants,"
        "titan_armor,stalker_cloak,large_medkit,super_stimpack,"
        "universal_antidote,ammo_energy,ammo_ap,electronics,"
        "chemicals,rare_crystal,energy_cell,combat_stim",
    ),
    (
        # art_extraction/16: 3 columns x 1 row of cartridge clusters.
        "ammo classes",
        "atlas_ammo_classes.png",
        3,
        1,
        "ammo_light,ammo_medium,ammo_heavy",
        "ammo_light,ammo_medium,ammo_heavy",
    ),
    (
        # art_extraction/33: four faction launcher sheets. USSR/Europe/China are
        # 4x3, the USA sheet is 3x3; only the eight real models are taken.
        "launchers ussr",
        "atlas_launchers_ussr.png",
        4,
        3,
        "rpg2,rpg7,rpg18,rpg22,rpg26,rpg29,rpg30,rpg32",
        "rpg2,rpg7,rpg18,rpg22,rpg26,rpg29,rpg30,rpg32",
    ),
    (
        "launchers usa",
        "atlas_launchers_usa.png",
        3,
        3,
        "m9a1,m20,m72,m67,m202,smaw,javelin,m3maaws",
        "m9a1,m20,m72,m67,m202,smaw,javelin,m3maaws",
    ),
    (
        "launchers europe",
        "atlas_launchers_europe.png",
        4,
        3,
        "cgm1,pf44,armbrust,lracf1,apilas,pf3,eryx,nlaw",
        "cgm1,pf44,armbrust,lracf1,apilas,pf3,eryx,nlaw",
    ),
    (
        "launchers china",
        "atlas_launchers_china.png",
        4,
        3,
        "type56_rpg,type69_rpg,type65_rr,pf89,pf98,hj73,hj8,hj12",
        "type56_rpg,type69_rpg,type65_rr,pf89,pf98,hj73,hj8,hj12",
    ),
    (
        # art_extraction/32: five Gauss panels on an otherwise empty 4x4 sheet.
        "gauss",
        "atlas_gauss.png",
        4,
        4,
        "gauss_scout,gauss_rifle,gauss_marksman,gauss_magnum,gauss_annihilator",
        "gauss_scout,gauss_rifle,gauss_marksman,gauss_magnum,gauss_annihilator",
    ),
    (
        # art_extraction/26: 4x4 backpack sheet, nine used panels.
        "backpacks",
        "atlas_backpacks.png",
        4,
        4,
        "duffel_bag,canvas_backpack,hero_pack_zubr,reserve_frame,tactical_backpack,"
        "assault_backpack,reserve_bedroll,hero_pack_struna,hero_pack_platon,hero_pack_givi,"
        "hero_pack_motorola,reserve_map",
        "duffel_bag,canvas_backpack,tactical_backpack,assault_backpack,hero_pack_struna,"
        "hero_pack_platon,hero_pack_givi,hero_pack_motorola,hero_pack_zubr",
    ),
    (
        # art_extraction/13: four prehistoric one-shot weapons.
        "prehistoric weapons",
        "prehistoric_weapons_icons_v0.3.0.png",
        2,
        2,
        "bone_pistol,pipe_carbine,scrap_hand_cannon,bone_sniper",
        "bone_pistol,pipe_carbine,scrap_hand_cannon,bone_sniper",
    ),
    (
        # art_extraction/13 section 1: resources live in icons/loot/.
        "resources",
        "resource_icons_v0.3.0.png",
        2,
        2,
        "scrap_metal,polymer,wood,sulfur",
        "scrap_metal,polymer,wood,sulfur",
    ),
    (
        # art_extraction/30: 4x2 textile/profession sheet; only thread and rope
        # are item icons, the rest live in icons/professions/.
        "textile",
        "atlas_textile_professions.png",
        4,
        2,
        "thread,rope,stalker,trader,scavenger",
        "thread,rope",
    ),
]

# The 8 armour sheets (art_extraction/18-armor-level-atlas.md, 5 columns x 3 rows,
# light/medium/heavy per row). They are missing from import/ right now, so the
# script skips them and the upscale pass keeps those 120 icons; dropping the
# files back in and re-running --only recut upgrades them to true re-cuts.
ARMOR_SETS = [
    (
        1,
        "scarecrow_hood,scarecrow_shirt,scarecrow_coat,scarecrow_trousers,scarecrow_boots,"
        "drifter_cap,drifter_vest,drifter_coat,drifter_trousers,drifter_boots,"
        "scrapper_helmet,scrapper_vest,scrapper_coat,scrapper_trousers,scrapper_boots",
    ),
    (
        2,
        "fox_hood,fox_vest,fox_cloak,fox_trousers,fox_boots,"
        "nomad_mask,nomad_vest,nomad_coat,nomad_trousers,nomad_boots,"
        "bear_hood,bear_vest,bear_coat,bear_trousers,bear_boots",
    ),
    (
        3,
        "shade_hood,shade_vest,shade_cloak,shade_trousers,shade_boots,"
        "caravaner_cap,caravaner_vest,caravaner_coat,caravaner_trousers,caravaner_boots,"
        "smith_mask,smith_apron,smith_coat,smith_trousers,smith_boots",
    ),
    (
        4,
        "scout_hood,scout_vest,scout_jacket,scout_trousers,scout_boots,"
        "soldier_helmet,soldier_vest,soldier_coat,soldier_trousers,soldier_boots,"
        "assault_helmet,assault_vest,assault_coat,assault_trousers,assault_boots",
    ),
    (
        5,
        "ghillie_hood,ghillie_vest,ghillie_cloak,ghillie_trousers,ghillie_boots,"
        "operator_helmet,operator_vest,operator_jacket,operator_trousers,operator_boots,"
        "ironclad_helmet,ironclad_vest,ironclad_coat,ironclad_trousers,ironclad_boots",
    ),
    (
        6,
        "pathfinder_hood,pathfinder_vest,pathfinder_cloak,pathfinder_trousers,pathfinder_boots,"
        "raider_helmet,raider_vest,raider_coat,raider_trousers,raider_boots,"
        "titan_helmet,titan_vest,titan_cuirass,titan_trousers,titan_boots",
    ),
    (
        7,
        "ghost_hood,ghost_vest,ghost_cloak,ghost_trousers,ghost_boots,"
        "centurion_helmet,centurion_vest,centurion_coat,centurion_trousers,centurion_boots,"
        "fortress_helmet,fortress_vest,fortress_coat,fortress_trousers,fortress_boots",
    ),
    (
        8,
        "phantom_hood,phantom_vest,phantom_cloak,phantom_trousers,phantom_boots,"
        "prototype_helmet,prototype_vest,prototype_coat,prototype_trousers,prototype_boots,"
        "colossus_helmet,colossus_vest,colossus_armor,colossus_trousers,colossus_boots",
    ),
]

for _level, _names in ARMOR_SETS:
    ATLASES.append(
        (
            f"armor l{_level}",
            f"armor_l{_level}_v0.3.0.png",
            5,
            3,
            _names,
            _names,
        )
    )


def run(cmd: list[str]) -> int:
    print("  $", " ".join(str(part) for part in cmd))
    return subprocess.call([str(part) for part in cmd])


def recut(dry_run: bool) -> list[str]:
    """Cut the available atlases at the big canvas; return the names written."""
    written: list[str] = []

    # art_extraction/34: the scroll sheet is one row of four figures that ignore
    # the drawn grid, so it needs `cut --panels 4`, not cut-grid.
    scrolls = IMPORT / "atlas_recipe_scrolls.png"
    if scrolls.exists():
        with tempfile.TemporaryDirectory(prefix="recut-scrolls-") as tmp_dir:
            tmp = Path(tmp_dir)
            print("[cut] recipe scrolls: atlas_recipe_scrolls.png -> 96x96")
            if not dry_run:
                code = run(
                    [
                        sys.executable,
                        str(CUTTER),
                        "cut",
                        str(scrolls),
                        "--out",
                        str(tmp),
                        "--prefix",
                        "scroll",
                        "--panels",
                        "4",
                        "--canvas-w",
                        str(CANVAS),
                        "--canvas-h",
                        str(CANVAS),
                        "--figure-h",
                        str(FIGURE_H),
                        "--align",
                        "center",
                    ]
                )
                mapping = {
                    "scroll_0": "scroll_uncommon",
                    "scroll_1": "scroll_rare",
                    "scroll_2": "scroll_epic",
                    "scroll_3": "scroll_blueprint",
                    "scroll_00": "scroll_uncommon",
                    "scroll_01": "scroll_rare",
                    "scroll_02": "scroll_epic",
                    "scroll_03": "scroll_blueprint",
                }
                if code == 0:
                    for source in sorted(tmp.glob("scroll_*.png")):
                        target_name = mapping.get(source.stem)
                        if target_name:
                            shutil.copyfile(source, LOOT / f"{target_name}.png")
                            written.append(target_name)
                else:
                    print("[warn] scroll sheet cut failed; keeping existing icons")

    for label, file, cols, rows, all_names, wanted in ATLASES:
        atlas = IMPORT / file
        if not atlas.exists():
            print(f"[skip] {label}: {atlas.name} is not in import/")
            continue
        wanted_names = [name for name in wanted.split(",") if name]
        with tempfile.TemporaryDirectory(prefix="recut-") as tmp_dir:
            tmp = Path(tmp_dir)
            print(f"[cut] {label}: {atlas.name} -> {CANVAS}x{CANVAS}")
            if dry_run:
                print(f"  (dry run) names: {','.join(wanted_names)}")
                written.extend(wanted_names)
                continue
            code = run(
                [
                    sys.executable,
                    str(CUTTER),
                    "cut-grid",
                    str(atlas),
                    "--out",
                    str(tmp),
                    "--cols",
                    str(cols),
                    "--rows",
                    str(rows),
                    "--names",
                    all_names,
                    "--canvas-w",
                    str(CANVAS),
                    "--canvas-h",
                    str(CANVAS),
                    "--figure-h",
                    str(FIGURE_H),
                    "--align",
                    "center",
                    "--despill-fringe" if label in FRINGE_DESPILL else "--despill",
                ]
            )
            if code != 0:
                print(f"[warn] cutter failed for {label}; falling back to upscale")
                continue
            for name in wanted_names:
                source = tmp / f"{name}.png"
                if not source.exists():
                    print(f"[warn] {label}: {name}.png was not produced")
                    continue
                # Loot icons live in their own folder; everything else is gear.
                target_dir = LOOT if (LOOT / f"{name}.png").exists() else OUT
                shutil.copyfile(source, target_dir / f"{name}.png")
                written.append(name)
    return written


def thicken(names: list[str], dry_run: bool) -> None:
    # Only weapon art is over-elongated; loot icons keep their natural aspect.
    existing = [name for name in names if (OUT / f"{name}.png").exists()]
    if not existing:
        return
    print(f"[thicken] aspect cap {MAX_ASPECT} on {len(existing)} re-cut icons")
    cmd = [
        sys.executable,
        str(THICKEN),
        "--dir",
        str(OUT),
        "--only",
        ",".join(existing),
        "--max-aspect",
        str(MAX_ASPECT),
    ]
    if dry_run:
        cmd.append("--dry-run")
    run(cmd)


def upscale(dry_run: bool) -> int:
    """Bring every remaining icon up to the target canvas."""
    touched = 0
    for path in sorted(OUT.glob("*.png")):
        with Image.open(path) as image:
            size = image.size
            if size[0] >= CANVAS and size[1] >= CANVAS:
                continue
            print(f"[upscale] {path.name}: {size[0]}x{size[1]} -> {CANVAS}")
            if dry_run:
                touched += 1
                continue
            big = image.convert("RGBA").resize((CANVAS, CANVAS), Image.LANCZOS)
            big = big.filter(ImageFilter.UnsharpMask(radius=1.2, percent=55, threshold=0))
            big.save(path)
            touched += 1
    return touched


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument(
        "--only",
        choices=("all", "recut", "upscale"),
        default="all",
        help="restrict the pass (upscale is the fallback for icons without a source)",
    )
    parser.add_argument("--report", action="store_true", help="print sizes and stop")
    args = parser.parse_args()

    if not OUT.is_dir():
        parser.error(f"missing icon directory {OUT}")

    if args.report:
        for directory in (OUT, LOOT):
            sizes: dict[tuple[int, int], int] = {}
            for path in directory.glob("*.png"):
                with Image.open(path) as image:
                    sizes[image.size] = sizes.get(image.size, 0) + 1
            print(f"== {directory.name}")
            for size, count in sorted(sizes.items()):
                print(f"{count:4d} icons at {size[0]}x{size[1]}")
        return 0

    recut_names: list[str] = []
    if args.only in ("all", "recut"):
        recut_names = recut(args.dry_run)
        thicken(recut_names, args.dry_run)

    upscaled = 0
    if args.only in ("all", "upscale"):
        upscaled = upscale(args.dry_run)

    print(f"re-cut from atlases: {len(recut_names)}")
    print(f"upscaled without a source: {upscaled}")
    print(f"{'(dry run, nothing written)' if args.dry_run else 'done'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
