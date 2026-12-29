# gen_weapon_sfx.py

Trims and normalizes CCO weapon SFX masters into small runtime MP3s in
`client/assets/audio/sfx/weapons/` (committed). Sources stay in `import/`
(gitignored): "Prepared SFX Library" (fire) and "Gunreload" (reload), both
OpenGameArt CCO.

- Fire masters are 96 kHz / 24-bit stereo with long room tails: takes a short
  window around the first shot (per-weapon start/duration table), mixes to
  mono, resamples to 44.1 kHz, short fade, peak-normalizes to 0.92, encodes
  MP3. Reload sounds are just mono-mixed and normalized to 0.9.
- 7 fire clips (pistol/rifle/carbine/smg/sniper/shotgun/mg) + 3 reload clips.
- Requires numpy + soundfile (`pip install soundfile`).
- `--check` verifies the output files exist (exit 1 if missing).
- Deterministic; idempotent overwrite.
