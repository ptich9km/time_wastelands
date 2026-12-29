# music.js

Global looping soundtrack, independent of screens: two HTMLAudio decks crossfade near each track's end; the module lives for the whole SPA lifetime so screen changes never stop or restart music. Gain 0.5, 6 s crossfade, 250 ms tick.

Exports:
- `MUSIC_TRACKS` / `MUSIC_TRACK_WEIGHTS` — nine current tracks (weight 20) plus six legacy ones (weight 10).
- `buildWeightedBag(list, weights, random)` — weighted shuffle bag: copies proportional to the smallest weight, every track appears at least once (no starvation).
- `readMusicState()` / `writeMusicState(index, time)` — resume position in `localStorage` (`music_state_v1`).
- `trackUrl(index)` — asset URL.
- `music` — `MusicPlayer` singleton; `armMusicOnGesture()` starts playback on the first user gesture.

State keys and track list must stay in sync with the files in `client/assets/audio/music/`.
