# audio.js

WebAudio sound layer: one shared `AudioContext`, no audio files for synthesized effects. Class `AudioSynth` (singleton export `audio`) owns the context, master volume (`audio_volume`) and mute (`audio_muted`) persisted in localStorage, and synthesizes UI blips, footsteps, hits, explosions and special weapon profiles.

Sampled SFX:
- Firearm/reload recordings under `/assets/audio/sfx/weapons/` (CCO, trimmed mono MP3s from `scripts/gen_weapon_sfx.py`).
- Melee impacts under `/assets/audio/sfx/melee/` matched by item tags (punch/axe/hammer).

Pure helpers (testable without an AudioContext):
- `weaponFireSound(info)` — item category/tags → sample name; launchers/gauss/energy/flare have dedicated synthesized profiles and must not fall through to the MG sample.
- `meleeImpactSound(info, random)` — picks a tag-matched impact sample.
- `weaponReloadSound(info)` — caliber-matched reload sample.

`armAudioOnGesture()` resumes the suspended context on the first user gesture (autoplay policy).
