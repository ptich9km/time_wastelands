#!/usr/bin/env python3
"""v1.07: wire the five reserve species from art_extraction/24 section 5.

Adds data/mobs.json entries, RU/EN names/descriptions, world spawn rows and
procedural runtime animation frames (48x48 for ordinary mobs, 192x192 6x6 boss
clips for hive_matriarch) plus base/golden 48x48 icons. Idempotent: existing
mob entries are kept and spawn rows are only appended once.
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance

ROOT = Path(__file__).resolve().parent.parent
MOBS_DIR = ROOT / "client" / "assets" / "mobs"
BOSS_DIR = ROOT / "client" / "assets" / "bosses"
OUTLINE = (18, 12, 10, 255)


def loot(guaranteed: list[tuple[str, tuple[int, int]]], rare: list[tuple[str, int, tuple[int, int]]]) -> dict:
    return {
        "guaranteed": [
            {"itemId": item_id, "weight": 1, "qty": list(qty)}
            for item_id, qty in guaranteed
        ],
        "rare": [
            {"itemId": item_id, "weight": weight, "qty": list(qty)}
            for item_id, weight, qty in rare
        ],
    }


def ability(aid: str, kind: str, name: str, *, ap: int = 8, rng: int = 2, radius: int = 0, cd: int = 3,
            dmg: float = 1.0, below: int = 100, phase: int = 0, ap_bonus: int = 0, buff_ttl: int = 2,
            effect: dict | None = None) -> dict:
    out = {
        "id": aid,
        "nameKey": f"ability.mob.{name}.name",
        "descriptionKey": f"ability.mob.{name}.desc",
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
    if kind == "rally_allies":
        out["apBonus"] = ap_bonus
        out["buffTtl"] = buff_ttl
    if effect:
        out["effect"] = effect
    return out


NEW_MOBS = [
    {
        "id": "rad_slug",
        "nameKey": "mob.rad_slug.name",
        "descriptionKey": "mob.rad_slug.desc",
        "level": 3,
        "hp": 46,
        "stats": {"str": 8, "agi": 5, "int": 4, "end": 11, "per": 6, "intel": 4},
        "attack": {"min": 6, "max": 10, "pen": 10, "range": 1, "damageType": "radiation"},
        "ai": "aggressive",
        "abilities": [],
        "moveAp": 3,
        "attackAp": 8,
        "xp": 0,
        "loot": loot([("chemicals", (1, 2))], [("spore_antidote", 20, (1, 1)), ("army_tag", 15, (1, 1))]),
        "spawnLevelRange": [2, 4],
        "tags": ["spore", "mutant", "radiation"],
    },
    {
        "id": "tunnel_worm",
        "nameKey": "mob.tunnel_worm.name",
        "descriptionKey": "mob.tunnel_worm.desc",
        "level": 4,
        "hp": 70,
        "stats": {"str": 13, "agi": 4, "int": 3, "end": 13, "per": 5, "intel": 3},
        "attack": {"min": 9, "max": 15, "pen": 15, "range": 1},
        "ai": "brute",
        "abilities": [],
        "moveAp": 4,
        "attackAp": 8,
        "xp": 0,
        "loot": loot([("sulfur", (1, 2))], [("medkit", 12, (1, 1)), ("army_tag", 20, (1, 2))]),
        "spawnLevelRange": [3, 5],
        "tags": ["animal", "worm", "burrow"],
    },
    {
        "id": "scrap_drone",
        "nameKey": "mob.scrap_drone.name",
        "descriptionKey": "mob.scrap_drone.desc",
        "level": 4,
        "hp": 42,
        "stats": {"str": 6, "agi": 18, "int": 14, "end": 8, "per": 14, "intel": 14},
        "attack": {"min": 6, "max": 11, "pen": 20, "range": 4, "damageType": "energy"},
        "ai": "skirmisher",
        "abilities": [],
        "moveAp": 5,
        "attackAp": 8,
        "xp": 0,
        "loot": loot([("scrap_metal", (1, 2))], [("electronics", 25, (1, 1)), ("ammo_energy", 15, (1, 1)), ("army_tag", 20, (1, 2))]),
        "spawnLevelRange": [3, 5],
        "tags": ["robot", "construct", "drone", "flying"],
    },
    {
        "id": "ghoul_stalker",
        "nameKey": "mob.ghoul_stalker.name",
        "descriptionKey": "mob.ghoul_stalker.desc",
        "level": 5,
        "hp": 78,
        "stats": {"str": 16, "agi": 16, "int": 5, "end": 12, "per": 10, "intel": 4},
        "attack": {"min": 11, "max": 17, "pen": 20, "range": 1},
        "ai": "pack",
        "abilities": [],
        "moveAp": 4,
        "attackAp": 8,
        "xp": 0,
        "loot": loot([("scrap_metal", (1, 2))], [("bandage", 30, (1, 1)), ("medkit", 15, (1, 1)), ("army_tag", 20, (1, 2))]),
        "spawnLevelRange": [4, 6],
        "tags": ["mutant", "undead", "humanoid"],
    },
    {
        "id": "hive_matriarch",
        "nameKey": "mob.hive_matriarch.name",
        "descriptionKey": "mob.hive_matriarch.desc",
        "level": 13,
        "hp": 560,
        "stats": {"str": 24, "agi": 12, "int": 14, "end": 24, "per": 16, "intel": 14},
        "attack": {"min": 38, "max": 58, "pen": 40, "range": 2},
        "ai": "brute",
        "abilities": [
            ability("brood_call", "rally_allies", "brood_call", ap=6, rng=1, radius=3, cd=3, ap_bonus=3, buff_ttl=2),
            ability("brood_charge", "slam", "brood_charge", rng=3, radius=1, cd=3, dmg=1.25, below=60, phase=2,
                    effect={"kind": "poison", "ttlRounds": 2}),
        ],
        "moveAp": 4,
        "attackAp": 8,
        "xp": 0,
        "loot": loot([("army_tag", (12, 24))], [("rare_crystal", 15, (1, 2)), ("ammo_medium", 25, (1, 2)), ("spore_antidote", 20, (1, 2))]),
        "spawnLevelRange": [12, 15],
        "tags": ["insect", "mutant", "boss_candidate"],
    },
]

I18N = {
    "ru": {
        "mob.rad_slug.name": "Радиационный слизень",
        "mob.rad_slug.desc": "Раздутая многоногая тварь с жёлтыми наростами вдоль спины. Оставляет радиоактивную слизь и бьёт ею в упор.",
        "mob.tunnel_worm.name": "Тоннельный червь",
        "mob.tunnel_worm.desc": "Толстый слепой червь с кольцом тупых зубов. Прогрызает породу и выползает из-под ног.",
        "mob.scrap_drone.name": "Дрон-падальщик",
        "mob.scrap_drone.desc": "Летающий сварной короб с толстым кожухом вентилятора. Собирает лом и бьёт коротким лазером.",
        "mob.ghoul_stalker.name": "Гуль-сталкер",
        "mob.ghoul_stalker.desc": "Высохший сгорбленный гуль с длинными руками и тупыми зубами. Нападает стаей из тени.",
        "mob.hive_matriarch.name": "Матка улья",
        "mob.hive_matriarch.desc": "Гигантская наседка улья в костяном панцире. Созывает выводок и обрушивает ядовитый удар по площади.",
        "ability.mob.brood_call.name": "Зов улья",
        "ability.mob.brood_call.desc": "Созывает выводок: +{bonus} AP союзникам в области на следующий ход.",
        "ability.mob.brood_charge.name": "Жалящий наскок",
        "ability.mob.brood_charge.desc": "Обрушивается на область и отравляет всех, кто не успел отойти.",
    },
    "en": {
        "mob.rad_slug.name": "Rad Slug",
        "mob.rad_slug.desc": "A bloated segmented slug with glowing yellow nodules along its back. Leaves radioactive slime and lashes out at point-blank range.",
        "mob.tunnel_worm.name": "Tunnel Worm",
        "mob.tunnel_worm.desc": "A thick blind worm with a ring of blunt teeth. Gnaws through rock and surfaces underfoot.",
        "mob.scrap_drone.name": "Scrap Drone",
        "mob.scrap_drone.desc": "A flying welded box with a thick fan duct. Scavenges scrap and fires a short laser.",
        "mob.ghoul_stalker.name": "Ghoul Stalker",
        "mob.ghoul_stalker.desc": "A gaunt hunched ghoul with long arms and blunt teeth. Hunts in packs from the shadows.",
        "mob.hive_matriarch.name": "Hive Matriarch",
        "mob.hive_matriarch.desc": "A giant insect queen in chitin plates. Calls her brood and brings a poisonous slam down on an area.",
        "ability.mob.brood_call.name": "Brood Call",
        "ability.mob.brood_call.desc": "Rallies the brood: +{bonus} AP to allies in the area next turn.",
        "ability.mob.brood_charge.name": "Stinging Charge",
        "ability.mob.brood_charge.desc": "Crashes into an area and poisons everyone who failed to step away.",
    },
}

WORLD_SPAWNS = {
    "ash_fields": [("rad_slug", 15)],
    "rotten_hollow": [("rad_slug", 20)],
    "deep_mine": [("tunnel_worm", 20)],
    "coal_pit": [("tunnel_worm", 20)],
    "mine_entrance": [("tunnel_worm", 15)],
    "rusty_factory": [("scrap_drone", 20)],
    "institute_9": [("scrap_drone", 15)],
    "old_hospital": [("ghoul_stalker", 20)],
    "quiet_domes": [("ghoul_stalker", 15)],
    "dead_facility": [("hive_matriarch", 8)],
    "sunken_city": [("hive_matriarch", 6)],
}


# ---------------------------------------------------------------------------
# Procedural sprite drawing (48-unit design grid, rendered at any output size)
# ---------------------------------------------------------------------------

class Pen:
    def __init__(self, size: int):
        self.out = size
        self.sup = size * 4
        self.k = self.sup / 48.0
        self.img = Image.new("RGBA", (self.sup, self.sup), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.img)

    def poly(self, pts, fill, outline=OUTLINE, width=5):
        sc = [(x * self.k, y * self.k) for x, y in pts]
        w = max(1, round(width * self.k / 4))
        self.d.polygon(sc, fill=fill)
        self.d.line(sc + [sc[0]], fill=outline, width=w, joint="curve")

    def ell(self, cx, cy, rx, ry, fill, outline=OUTLINE, width=5):
        k = self.k
        w = max(1, round(width * k / 4))
        self.d.ellipse(((cx - rx) * k, (cy - ry) * k, (cx + rx) * k, (cy + ry) * k), fill=fill, outline=outline, width=w)

    def rect(self, x0, y0, x1, y1, fill, outline=OUTLINE, width=5, radius=2):
        k = self.k
        w = max(1, round(width * k / 4))
        self.d.rounded_rectangle((x0 * k, y0 * k, x1 * k, y1 * k), radius=radius * k, fill=fill, outline=outline, width=w)

    def line(self, pts, fill, width=4):
        k = self.k
        w = max(1, round(width * k / 4))
        self.d.line([(x * k, y * k) for x, y in pts], fill=fill, width=w, joint="curve")

    def done(self) -> Image.Image:
        return self.img.resize((self.out, self.out), Image.Resampling.LANCZOS)


def draw_rad_slug(size: int) -> Image.Image:
    p = Pen(size)
    body = (150, 164, 112, 255)
    dark = (84, 104, 70, 255)
    pale = (212, 214, 164, 255)
    glow = (238, 220, 70, 255)
    # heavy crawling body
    p.ell(23, 31, 18, 10, body)
    p.ell(35, 27, 9, 8, body)
    # segmented folds
    for x in (10, 17, 24, 31):
        p.line([(x, 23), (x - 2, 35)], dark, width=4)
    # glowing back nodules
    for x, y, r in ((12, 24, 2.2), (19, 21, 2.6), (27, 22, 2.4), (33, 20, 2.0)):
        p.ell(x, y, r, r, glow, outline=dark, width=4)
    # stubby eye stalks and drooling mouth
    p.line([(38, 22), (41, 16)], body, width=5)
    p.ell(42, 14, 2.6, 2.6, pale, outline=dark, width=4)
    p.ell(41, 30, 4, 3, dark, outline=dark, width=3)
    p.line([(43, 33), (46, 35)], pale, width=4)
    return p.done()


def draw_tunnel_worm(size: int) -> Image.Image:
    p = Pen(size)
    ring = (124, 104, 86, 255)
    dark = (72, 56, 46, 255)
    plate = (188, 174, 146, 255)
    teeth = (236, 224, 190, 255)
    # thick peristaltic body curving up
    p.ell(18, 33, 14, 11, ring)
    p.ell(28, 26, 11, 10, ring)
    p.ell(35, 19, 9, 9, ring)
    # rings
    for cx, cy, rx, ry in ((10, 33, 3, 9), (19, 30, 3, 10), (28, 23, 3, 9)):
        p.ell(cx, cy, rx, ry, dark, outline=dark, width=3)
    # armored head plate
    p.ell(37, 16, 7, 7, plate, outline=dark, width=6)
    # circular mouth
    p.ell(41, 15, 4.2, 4.2, dark, outline=dark, width=4)
    for i in range(6):
        import math
        ang = i * math.pi / 3
        p.ell(41 + math.cos(ang) * 2.8, 15 + math.sin(ang) * 2.8, 1.0, 1.0, teeth, outline=teeth, width=2)
    # stubby spikes
    for x, y in ((13, 22), (22, 17), (31, 10)):
        p.poly([(x - 2, y), (x, y - 5), (x + 3, y)], plate, width=4)
    return p.done()


def draw_scrap_drone(size: int) -> Image.Image:
    p = Pen(size)
    metal = (132, 142, 146, 255)
    dark = (70, 78, 82, 255)
    orange = (214, 130, 42, 255)
    lens = (92, 214, 232, 255)
    red = (226, 72, 58, 255)
    # thick ducted fan ring on top
    p.ell(24, 13, 12, 6, dark)
    p.ell(24, 13, 7, 3.2, metal, outline=dark, width=4)
    # box body
    p.rect(12, 17, 36, 35, metal, radius=5)
    p.rect(15, 20, 24, 27, orange, outline=dark, width=4, radius=2)
    # camera lens face
    p.ell(31, 27, 5, 5, dark, outline=dark, width=5)
    p.ell(32, 27, 2.4, 2.4, lens, outline=dark, width=3)
    # grab arms and fat battery
    p.line([(13, 29), (6, 34), (5, 39)], dark, width=5)
    p.line([(35, 29), (42, 34), (43, 39)], dark, width=5)
    p.rect(18, 35, 30, 43, dark, radius=3)
    p.ell(24, 39, 2.2, 2.2, red, outline=dark, width=3)
    # warning patches
    p.line([(14, 33), (20, 33)], orange, width=4)
    p.line([(28, 33), (34, 33)], orange, width=4)
    return p.done()


def draw_ghoul_stalker(size: int) -> Image.Image:
    p = Pen(size)
    skin = (118, 108, 88, 255)
    dark = (66, 58, 48, 255)
    rag = (86, 66, 54, 255)
    eye = (214, 236, 164, 255)
    # hunched torso and long legs
    p.ell(24, 27, 9, 9, skin)
    p.poly([(17, 32), (22, 32), (20, 45), (15, 45)], dark)
    p.poly([(26, 32), (31, 32), (34, 45), (29, 45)], dark)
    p.poly([(17, 31), (32, 33), (31, 38), (18, 37)], rag, width=5)
    # long arms hanging past knees
    p.poly([(16, 23), (10, 34), (6, 42), (11, 43), (15, 35), (20, 27)], skin)
    p.poly([(32, 23), (39, 33), (43, 41), (38, 43), (34, 35), (29, 27)], skin)
    # bony shoulders
    p.ell(15, 23, 4, 4, dark)
    p.ell(33, 23, 4, 4, dark)
    # head with wide jaw
    p.ell(30, 17, 6.5, 6, skin)
    p.poly([(29, 19), (39, 21), (36, 25), (29, 24)], dark, width=5)
    for x in (33, 36):
        p.line([(x, 21), (x, 23)], eye, width=3)
    # eyes
    p.ell(32, 15, 1.6, 1.6, eye, outline=dark, width=3)
    # claws
    for cx, cy in ((5, 42), (10, 43), (39, 43), (44, 41)):
        p.line([(cx, cy), (cx + 1, 46)], eye, width=3)
    return p.done()


def draw_hive_matriarch(size: int) -> Image.Image:
    p = Pen(size)
    chitin = (128, 72, 48, 255)
    dark = (66, 34, 24, 255)
    bone = (214, 196, 156, 255)
    glow = (236, 190, 72, 255)
    red = (228, 72, 54, 255)
    # bloated segmented abdomen behind
    p.ell(17, 30, 14, 12, chitin)
    for x, y, r in ((8, 26, 3), (12, 34, 3.2), (18, 38, 2.8), (22, 31, 2.4)):
        p.ell(x, y, r, r, dark, outline=dark, width=3)
    # thorax and armoured plates
    p.ell(29, 27, 11, 10, chitin)
    p.ell(30, 25, 7, 6, bone, outline=dark, width=5)
    # six heavy legs
    for pts in (
        [(22, 32), (15, 40), (11, 45)],
        [(27, 34), (24, 42), (24, 46)],
        [(33, 34), (36, 42), (40, 46)],
        [(22, 23), (14, 24), (9, 28)],
        [(27, 20), (24, 14), (19, 12)],
        [(34, 23), (41, 25), (46, 29)],
    ):
        p.line(pts, dark, width=6)
    # blade arms
    p.poly([(36, 23), (45, 17), (47, 21), (39, 28)], bone, width=5)
    p.poly([(34, 30), (44, 34), (44, 39), (34, 35)], bone, width=5)
    # horned head with four glowing eyes
    p.ell(35, 20, 6, 5.5, dark)
    p.poly([(31, 16), (29, 11), (34, 15)], bone, width=4)
    p.poly([(38, 16), (41, 11), (40, 18)], bone, width=4)
    for x, y in ((33, 19), (36, 19), (34, 22), (37, 22)):
        p.ell(x, y, 1.1, 1.1, red if x > 35 else glow, outline=dark, width=2)
    # glowing sacs between plates
    p.ell(27, 32, 2.2, 2.2, glow, outline=dark, width=3)
    return p.done()


DRAW = {
    "rad_slug": (draw_rad_slug, False),
    "tunnel_worm": (draw_tunnel_worm, False),
    "scrap_drone": (draw_scrap_drone, False),
    "ghoul_stalker": (draw_ghoul_stalker, False),
    "hive_matriarch": (draw_hive_matriarch, True),
}


def transform_frame(base: Image.Image, dx: float, dy: float, scale: float, angle: float, bright: float = 1.0) -> Image.Image:
    size = base.size[0]
    img = base
    if scale != 1.0:
        n = max(1, round(size * scale))
        img = img.resize((n, n), Image.Resampling.BICUBIC)
    if angle:
        img = img.rotate(angle, resample=Image.Resampling.BICUBIC, expand=False)
        if img.size != (size, size):
            canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
            canvas.alpha_composite(img, ((size - img.size[0]) // 2, (size - img.size[1]) // 2))
            img = canvas
    if img.size != (size, size):
        canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        canvas.alpha_composite(img, ((size - img.size[0]) // 2, (size - img.size[1]) // 2))
        img = canvas
    if bright != 1.0:
        rgb = ImageEnhance.Brightness(img.convert("RGB")).enhance(bright).convert("RGBA")
        rgb.putalpha(img.getchannel("A"))
        img = rgb
    if dx or dy:
        canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        canvas.alpha_composite(img, (round(dx), round(dy)))
        img = canvas
    return img


def write_clips(base: Image.Image, out_dir: Path, prefix: str, clips: dict[str, int], size: int) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    unit = size / 48.0
    for clip, count in clips.items():
        for i in range(count):
            t = i / max(1, count - 1) if count > 1 else 0
            dx = dy = 0.0
            scale = 1.0
            angle = 0.0
            bright = 1.0
            if clip == "idle":
                dy = [0, -1, 0, 1, 0, -1][i % 6] * unit
                scale = 1.0 + (0.015 if i % 2 else 0)
            elif clip == "walk":
                dx = [-1, 1, 1, -1, 0, 1][i % 6] * unit
                dy = [0, -1, 0, -1, 0, -1][i % 6] * unit
                angle = [-4, 4, -3, 4, 0, 3][i % 6]
            elif clip == "attack":
                dx = [0, 2, 5, 2, 0, 0][i % 6] * unit
                scale = [1.0, 1.05, 1.1, 1.06, 1.02, 1.0][i % 6]
                bright = [1.0, 1.08, 1.25, 1.1, 1.02, 1.0][i % 6]
            elif clip == "special":
                dy = [0, -2, -3, -1, 0, 0][i % 6] * unit
                scale = [1.0, 1.06, 1.14, 1.08, 1.02, 1.0][i % 6]
                bright = [1.0, 1.1, 1.28, 1.12, 1.03, 1.0][i % 6]
            elif clip == "phase":
                scale = [1.0, 1.12, 1.24, 1.12, 1.02, 1.0][i % 6]
                bright = [1.0, 1.12, 1.3, 1.15, 1.04, 1.0][i % 6]
            elif clip == "death":
                angle = [0, 18, 38, 62, 80][i] if count == 5 else [0, 24, 55][i]
                dy = [1, 4, 7, 10, 12][i] * unit if count == 5 else [2, 6, 10][i] * unit
                scale = [1.0, 0.98, 0.92, 0.86, 0.8][i] if count == 5 else [1.0, 0.94, 0.86][i]
                bright = [0.95, 0.85, 0.75, 0.68, 0.62][i] if count == 5 else [0.9, 0.78, 0.68][i]
            frame = transform_frame(base, dx, dy, scale, angle, bright)
            frame.save(out_dir / f"{prefix}_{clip}_{i + 1}.png")


def write_art() -> None:
    for mob_id, (draw_fn, boss) in DRAW.items():
        base = draw_fn(48)
        MOBS_DIR.mkdir(parents=True, exist_ok=True)
        base.save(MOBS_DIR / f"{mob_id}.png")
        if boss:
            boss_base = draw_fn(192)
            write_clips(
                boss_base,
                BOSS_DIR / mob_id,
                mob_id,
                {"idle": 6, "walk": 6, "attack": 6, "special": 6, "phase": 6, "death": 5},
                192,
            )
        else:
            write_clips(
                base,
                MOBS_DIR / mob_id,
                mob_id,
                {"idle": 4, "walk": 4, "attack": 4, "death": 3},
                48,
            )
    subprocess.run(
        [
            sys.executable,
            str(ROOT / "art_extraction" / "tools" / "gold_variant.py"),
            "--dir",
            str(MOBS_DIR),
            "--only",
            ",".join(DRAW),
            "--force",
        ],
        check=True,
    )


def main() -> None:
    path = ROOT / "data" / "mobs.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    existing = {m["id"]: m for m in data["mobs"]}
    added = 0
    for mob in NEW_MOBS:
        if mob["id"] not in existing:
            data["mobs"].append(mob)
            existing[mob["id"]] = mob
            added += 1
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"reserve mobs added: {added}")

    for lang, keys in I18N.items():
        ipath = ROOT / "data" / "i18n" / f"{lang}.json"
        raw = json.loads(ipath.read_text(encoding="utf-8"))
        dict_ = raw.get("dict", raw)
        for key, value in keys.items():
            dict_[key] = value
        ipath.write_text(json.dumps(raw, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    world_path = ROOT / "data" / "world.json"
    world = json.loads(world_path.read_text(encoding="utf-8"))
    spawn_changed = 0
    for loc in world["locations"]:
        extra = WORLD_SPAWNS.get(loc["id"])
        if not extra:
            continue
        table = loc.get("spawnTable") or []
        have = {row["mobId"] for row in table}
        for mob_id, weight in extra:
            if mob_id not in have:
                table.append({"mobId": mob_id, "weight": weight, "min": 1, "max": 2 if mob_id in {"rad_slug", "tunnel_worm", "scrap_drone", "ghoul_stalker"} else 1})
                spawn_changed += 1
        loc["spawnTable"] = table
    world_path.write_text(json.dumps(world, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"reserve spawn rows added: {spawn_changed}")

    write_art()


if __name__ == "__main__":
    main()
