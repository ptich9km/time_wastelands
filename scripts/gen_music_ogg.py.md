# gen_music_ogg.py

Converts WAV music masters from `import/music/` (gitignored, human-owned) to
loop-friendly OGG Vorbis in `client/assets/audio/music/` (libvorbis quality 4,
~128 kbps; metadata stripped).

- A fixed 15-entry MAP translates source filenames to runtime names; the
  current batch is weighted 20 in the smart player, the original six weight 10.
- Requires ffmpeg (`--ffmpeg`, `FFMPEG` env, or PATH; exits if absent).
- `--check` only verifies all masters are present (no transcoding).
- Idempotent overwrite of the 15 runtime files; outputs are committed with the
  game.
- Note: script messages are in Russian by design (operator-facing, not i18n
  keys) — this is user-facing script output, not code comment text.
