# Audio credits

## Music

Music masters live in `import/music/` and are converted to OGG by
`scripts/gen_music_ogg.py`. Runtime tracks are in `client/assets/audio/music/`.

## Weapon SFX (v0.19)

| Runtime file | Source | Author / license |
|---|---|---|
| `pistol.mp3` | `1911/A_42P.wav` | The Free Firearm Sound Library, CC0 |
| `rifle.mp3` | `AK-47/C_28P.wav` | The Free Firearm Sound Library, CC0 |
| `carbine.mp3` | `AR-15/D_32P.wav` | The Free Firearm Sound Library, CC0 |
| `smg.mp3` | `PPSh/P_22P.wav` | The Free Firearm Sound Library, CC0 |
| `sniper.mp3` | `Mosin Nagant/M_21P.wav` | The Free Firearm Sound Library, CC0 |
| `shotgun.mp3` | `Model 12/K_17P.wav` | The Free Firearm Sound Library, CC0 |
| `mg.mp3` | `AK-47/C_27P.wav` | The Free Firearm Sound Library, CC0 |
| `reload_pistol.mp3` | `Gunreload/gunreload1.wav` | Gun reload sounds, CC0 |
| `reload_rifle.mp3` | `Gunreload/assaultriflereload1.wav` | Gun reload sounds, CC0 |
| `reload_shotgun.mp3` | `Gunreload/shotguncock.wav` | Gun reload sounds, CC0 |

Sources:

- https://opengameart.org/content/the-free-firearm-sound-library
- https://opengameart.org/content/gun-reload-sounds

The originals stay in `import/` (gitignored). Runtime files are trimmed to
0.5–1.8 seconds, mixed to mono, resampled to 44.1 kHz, normalized and encoded
as compact MP3 in `client/assets/audio/sfx/weapons/` (~126 KB for all ten).

Regenerate:

```bash
python scripts/gen_weapon_sfx.py
python scripts/gen_weapon_sfx.py --check
```

Requires `numpy` and `soundfile` (`python -m pip install soundfile`). The
script windows, normalization and MP3 encoding live in
`scripts/gen_weapon_sfx.py`.

## Selection rules

`client/js/audio.js` maps the equipped weapon to a sample:

- `tags: shotgun` → `shotgun`;
- `weaponCategory: sniper` or `tags: sniper` → `sniper`;
- `weaponCategory: heavy` or `tags: machine_gun` → `mg`;
- `tags: smg` → `smg`;
- M4/AR-15/M16/HK416/G36/FAMAS/SCAR/ACR ids → `carbine`;
- `tags: rifle` → `rifle`;
- `weaponCategory: light` or `tags: pistol` → `pistol`;
- `weaponCategory: medium` → `rifle`;
- melee, flare and energy weapons keep the synthesized fallback.

Reloads: light/pistol → `reload_pistol`, shotgun → `reload_shotgun`, other
long guns → `reload_rifle`. Missing or not-yet-loaded samples fall back to the
old synthesized click/blast, so a failed fetch never breaks combat.
