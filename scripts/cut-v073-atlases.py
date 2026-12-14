#!/usr/bin/env python3
"""Cut the v0.73 art atlases (art_extraction docs 46-54) into runtime frames.

Idempotent: every run re-cuts the PNGs from `import/` into `client/assets/`.
Doc 52 decals atlas is not shipped yet, so only combat_vfx_atlas is cut here.
"""
from pathlib import Path
import subprocess
import sys
from collections import deque
from PIL import Image
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / "art_extraction" / "tools" / "sprite_tools.py"


def drop_detached_above(path):
    """Remove stray components floating above the figure (cell bleed)."""
    img = Image.open(path).convert("RGBA")
    arr = np.array(img)
    mask = arr[..., 3] > 32
    height, width = mask.shape
    seen = np.zeros_like(mask)
    comps = []
    for y in range(height):
        for x in range(width):
            if not mask[y, x] or seen[y, x]:
                continue
            queue = deque([(y, x)])
            seen[y, x] = True
            pts = []
            while queue:
                cy, cx = queue.popleft()
                pts.append((cy, cx))
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < height and 0 <= nx < width and mask[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True
                            queue.append((ny, nx))
            ys = [p[0] for p in pts]
            xs = [p[1] for p in pts]
            comps.append((len(pts), min(ys), max(ys), min(xs), max(xs), pts))
    if len(comps) <= 1:
        return
    main_top = max(comps, key=lambda c: c[0])[1]
    keep_ids = {id(c) for c in comps if c[0] == max(x[0] for x in comps) or c[2] >= main_top - 2}
    for comp in comps:
        if id(comp) in keep_ids:
            continue
        for y, x in comp[5]:
            arr[y, x, 3] = 0
    Image.fromarray(arr, "RGBA").save(path)


def cut(image, out, cols, rows, names, canvas, figure_h, align="center", feet_y=None):
    cmd = [
        sys.executable, str(TOOLS), "cut-grid", str(ROOT / "import" / image),
        "--out", str(ROOT / out),
        "--cols", str(cols), "--rows", str(rows),
        "--names", ",".join(names),
        "--canvas-w", str(canvas), "--canvas-h", str(canvas),
        "--figure-h", str(figure_h), "--align", align, "--despill-fringe",
    ]
    if feet_y is not None:
        cmd += ["--feet-y", str(feet_y)]
    subprocess.run(cmd, check=True)
    for name in names:
        path = ROOT / out / f"{name}.png"
        img = Image.open(path)
        if img.size != (canvas, canvas):
            raise SystemExit(f"{path}: expected {canvas}x{canvas}, got {img.size}")


def main():
    # 46 cursors
    cut(
        "cursor_static_atlas.png", "client/assets/cursors/gather", 4, 4,
        ["wild_mushroom_far", "wild_mushroom_blocked", "wild_herbs_far", "wild_herbs_blocked",
         "crate_far", "crate_blocked", "pointer_default", "pointer_blocked"],
        32, 28,
    )
    # Move the two generic pointers out of gather/ to cursors/.
    for name in ("pointer_default", "pointer_blocked"):
        src = ROOT / "client/assets/cursors/gather" / f"{name}.png"
        dst = ROOT / "client/assets/cursors" / f"{name}.png"
        if src.exists():
            dst.write_bytes(src.read_bytes())
            src.unlink()
    cut(
        "cursor_gather_anim_atlas.png", "client/assets/cursors/gather", 4, 4,
        [f"{key}_ready_{i}" for key in ("wild_mushroom", "wild_herbs", "crate") for i in range(4)],
        32, 28,
    )

    # 47 craft backgrounds (central 1024x448 band -> 1600x700)
    im = Image.open(ROOT / "import" / "craft_branch_atlas.png").convert("RGB")
    out = ROOT / "client/assets/craft"
    out.mkdir(parents=True, exist_ok=True)
    for name, (cx, cy) in {
        "branch_bg_workshop": (0, 0),
        "branch_bg_forge": (1, 0),
        "branch_bg_kitchen": (0, 1),
        "branch_bg_armory": (1, 1),
    }.items():
        cell = im.crop((cx * 1024, cy * 1024, (cx + 1) * 1024, (cy + 1) * 1024))
        band = cell.crop((0, 288, 1024, 736)).resize((1600, 700), Image.Resampling.LANCZOS)
        band.save(out / f"{name}.png")
    cut(
        "craft_workers_atlas.png", "client/assets/craft/workers", 4, 4,
        [f"{clip}_{i}" for clip in ("smith", "cook", "armorer", "gunsmith") for i in range(1, 5)],
        128, 112, align="bottom", feet_y=118,
    )
    for path in (ROOT / "client/assets/craft/workers").glob("*.png"):
        drop_detached_above(path)
    # The generator watermark sits in the lower-right panel of the sheet
    # (gunsmith frame 4). Frame 4 returns to the frame-1 pose, so reuse it.
    (ROOT / "client/assets/craft/workers/gunsmith_4.png").write_bytes(
        (ROOT / "client/assets/craft/workers/gunsmith_1.png").read_bytes()
    )

    # 48 forage props
    cut(
        "battle_forage_props_atlas.png", "client/assets/forage", 4, 4,
        ["wild_mushroom", "wild_herbs", "wasteland_berries", "edible_roots",
         "mutant_egg", "fat_grubs", "clean_water", "scrap_cache",
         "salt_crust", "wild_gourd", "ember_fungus", "spore_pod"],
        64, 56,
    )
    cut(
        "battle_forage_anim_atlas.png", "client/assets/forage/anim", 4, 4,
        [f"{key}_ready_{i}" for key in ("wild_mushroom", "wild_herbs", "scrap_cache") for i in range(4)],
        64, 56,
    )

    # 49 status icons and token overlays
    cut(
        "status_effect_icons_atlas.png", "client/assets/icons/status", 4, 4,
        ["burn", "poison", "bleed", "stun", "smoke", "flash",
         "buff", "stealth", "arm_broken", "leg_broken", "concussion", "overheat"],
        32, 28,
    )
    cut(
        "token_status_fx_atlas.png", "client/assets/fx/status", 4, 4,
        [f"{key}_{i}" for key in ("burn", "poison", "stun", "buff") for i in range(4)],
        64, 56,
    )

    # 50 abilities
    cut(
        "ability_icons_atlas.png", "client/assets/icons/abilities", 5, 4,
        ["pyrokinesis", "cure", "antidote", "blinding_ray", "psi_shield",
         "psi_stun", "supernova", "viper_bite", "inferno", "distant_cure",
         "barricade", "one_shot_one_death", "sneak", "trench", "restore",
         "double_medkit", "run"],
        32, 28,
    )
    cut(
        "ability_cast_fx_atlas.png", "client/assets/fx/abilities", 4, 4,
        [f"{key}_{i}" for key in ("pyro", "heal", "shield", "nova") for i in range(4)],
        64, 56,
    )

    # 51 skills and craft branches + animated tab icons
    cut(
        "skill_branch_icons_atlas.png", "client/assets/icons/skills", 4, 4,
        ["skill_weapon_light", "skill_weapon_medium", "skill_weapon_heavy",
         "skill_weapon_sniper", "skill_weapon_melee", "skill_armor",
         "skill_medicine", "skill_cooking"],
        32, 28,
    )
    cut(
        "skill_branch_icons_atlas.png", "client/assets/craft", 4, 4,
        ["_skip_light", "_skip_medium", "_skip_heavy", "_skip_sniper",
         "_skip_melee", "_skip_armor", "_skip_medicine", "_skip_cooking",
         "branch_weapon", "branch_launcher", "branch_armor", "branch_ammo",
         "branch_backpack", "branch_food", "branch_items"],
        32, 28,
    )
    for path in (ROOT / "client/assets/craft").glob("_skip_*.png"):
        path.unlink()
    cut(
        "skill_tab_anim_atlas.png", "client/assets/icons/ui/anim", 4, 4,
        [f"{key}_{i}" for key in ("cooking", "medicine", "craft", "psi") for i in range(4)],
        32, 28,
    )

    # 52 combat vfx
    cut(
        "combat_vfx_atlas.png", "client/assets/fx/combat", 4, 4,
        [f"{key}_{i}" for key in ("impact", "slash", "explosion", "acid") for i in range(4)],
        96, 88,
    )

    # 53 buff/stat icons and animated dishes
    cut(
        "buff_stat_icons_atlas.png", "client/assets/icons/buffs", 4, 4,
        ["stat_str", "stat_agi", "stat_int", "stat_end",
         "stat_per", "stat_intel", "buff_food", "buff_hp",
         "buff_ap", "buff_psi", "buff_regen", "buff_exp"],
        32, 28,
    )
    cut(
        "dish_anim_atlas.png", "client/assets/fx/food", 4, 4,
        [f"{key}_{i}" for key in ("mushroom_stew", "meat_stew", "herb_tea", "root_flatbread") for i in range(4)],
        96, 88,
    )
    # Same generator watermark in the last panel of the dish sheet.
    (ROOT / "client/assets/fx/food/root_flatbread_3.png").write_bytes(
        (ROOT / "client/assets/fx/food/root_flatbread_0.png").read_bytes()
    )

    # 54 map markers
    cut(
        "map_markers_atlas.png", "client/assets/icons/map", 4, 4,
        ["marker_battle", "marker_caravan", "marker_boss", "marker_teleport",
         "marker_event", "marker_shop", "marker_workshop", "marker_bank",
         "marker_hospital", "marker_arena", "marker_dungeon", "marker_quest"],
        32, 28,
    )
    cut(
        "map_markers_anim_atlas.png", "client/assets/fx/map", 4, 4,
        [f"{key}_{i}" for key in ("battle_pulse", "caravan_move", "teleport_glow", "boss_aura") for i in range(4)],
        48, 42,
    )


if __name__ == "__main__":
    main()
