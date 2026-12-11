// v0.5: global looping soundtrack. Two HTMLAudio decks crossfade near the end
// of each track; the module lives for the whole SPA lifetime, so screen changes
// never stop or restart the music.
// v0.8: weighted shuffle bag. The current nine tracks are twice as likely as
// the original six, but every legacy track still appears once per bag.

import { audio } from './audio.js';

const CURRENT_TRACKS = new Set([
  'ural_winter_new.ogg',
  'ural_dawn.ogg',
  'endless_rain.ogg',
  'battlefield.ogg',
  'danger_around_the_corner.ogg',
  'heavy_decision.ogg',
  'we_are_a_team.ogg',
  'we_are_a_team_2.ogg',
  'coordinated_labor.ogg',
]);

export const MUSIC_TRACKS = [
  ...CURRENT_TRACKS,
  'ural_wasteland_1.ogg',
  'ural_drift_1.ogg',
  'ural_wasteland_2.ogg',
  'ural_drift_2.ogg',
  'ural_winter.ogg',
  'ural_drift_3.ogg',
];

export const MUSIC_TRACK_WEIGHTS = Object.fromEntries(
  MUSIC_TRACKS.map((file) => [file, CURRENT_TRACKS.has(file) ? 20 : 10]),
);

export const MUSIC_CROSSFADE_SECONDS = 6;
const MUSIC_GAIN = 0.5;
const TICK_MS = 250;
const FADE_STEP_MS = 100;
const MUSIC_ENABLED_KEY = 'music_enabled';
export const MUSIC_STATE_KEY = 'music_state_v1';

/**
 * Fisher-Yates shuffle in place; returns the same array.
 * @template T
 * @param {T[]} list
 * @param {() => number} [random]
 * @returns {T[]}
 */
function shuffle(list, random = Math.random) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/**
 * Weighted shuffle bag: copies are proportional to the smallest weight, so a
 * 20/10 pair gives two copies and one copy. Every track gets at least one slot,
 * which keeps low-weight/legacy tracks from being starved.
 */
export function buildWeightedBag(
  tracks = MUSIC_TRACKS,
  weights = MUSIC_TRACK_WEIGHTS,
  random = Math.random,
) {
  const entries = tracks.map((file, index) => ({
    index,
    weight: Math.max(1, Number(weights[file]) || 1),
  }));
  const minWeight = Math.min(...entries.map((entry) => entry.weight));
  const bag = [];
  for (const entry of entries) {
    const copies = Math.max(1, Math.round(entry.weight / minWeight));
    for (let i = 0; i < copies; i += 1) bag.push(entry.index);
  }
  return shuffle(bag, random);
}

/** @returns {{ index: number, file: string, time: number, savedAt: number } | null} */
export function readMusicState() {
  try {
    const raw = window.localStorage.getItem(MUSIC_STATE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object') return null;
    const file = typeof value.file === 'string' ? value.file : null;
    const byFile = file ? MUSIC_TRACKS.indexOf(file) : -1;
    const index = byFile >= 0 ? byFile : Number(value.index);
    const time = Number(value.time);
    if (!Number.isInteger(index) || index < 0 || index >= MUSIC_TRACKS.length) return null;
    if (!Number.isFinite(time) || time < 0) return null;
    return { index, file: MUSIC_TRACKS[index], time, savedAt: Number(value.savedAt) || 0 };
  } catch {
    return null;
  }
}

/**
 * @param {number} index
 * @param {number} time
 */
export function writeMusicState(index, time) {
  const safeIndex = ((Math.trunc(index) % MUSIC_TRACKS.length) + MUSIC_TRACKS.length)
    % MUSIC_TRACKS.length;
  try {
    window.localStorage.setItem(
      MUSIC_STATE_KEY,
      JSON.stringify({
        file: MUSIC_TRACKS[safeIndex],
        index: safeIndex,
        time,
        savedAt: Date.now(),
      }),
    );
  } catch {
    // Storage can be unavailable in private mode.
  }
}

function readMusicEnabled() {
  try {
    return window.localStorage.getItem(MUSIC_ENABLED_KEY) !== '0';
  } catch {
    return true;
  }
}

/**
 * @param {number} index
 * @returns {string}
 */
export function trackUrl(index) {
  return `/assets/audio/music/${MUSIC_TRACKS[index % MUSIC_TRACKS.length]}`;
}

class MusicPlayer {
  constructor() {
    /** @type {HTMLAudioElement[]} */
    this.decks = [];
    const savedState = readMusicState();
    this.index = savedState?.index ?? 0;
    this.pendingTime = savedState?.time ?? 0;
    this.active = 0;
    /** @type {number[]} */
    this.bag = [];
    /** @type {number | null} */
    this.preparedIndex = null;
    /** @type {number[]} */
    this.levels = [0, 0];
    this.started = false;
    this.fading = false;
    this.enabled = readMusicEnabled();
    /** @type {ReturnType<typeof setInterval> | null} */
    this.tickTimer = null;
    /** @type {ReturnType<typeof setInterval> | null} */
    this.fadeTimer = null;
    this.lastPersistAt = 0;
  }

  ensureDecks() {
    if (this.decks.length === 2 || typeof Audio === 'undefined') return;
    for (let i = 0; i < 2; i += 1) {
      const deck = new Audio();
      deck.preload = 'auto';
      deck.loop = false;
      deck.volume = 0;
      deck.addEventListener('ended', () => {
        if (this.decks[this.active] === deck) this.crossfadeNext();
      });
      this.decks.push(deck);
    }
  }

  current() {
    return this.decks[this.active];
  }

  nextDeck() {
    return this.decks[1 - this.active];
  }

  targetVolume() {
    return !this.enabled || audio.muted ? 0 : audio.volume * MUSIC_GAIN;
  }

  syncVolume() {
    const target = this.targetVolume();
    this.decks.forEach((deck, index) => {
      deck.volume = Math.min(1, Math.max(0, target * (this.levels[index] ?? 0)));
    });
  }

  prepareNext() {
    const deck = this.nextDeck();
    if (!deck) return;
    const nextIndex = this.drawNextIndex();
    this.preparedIndex = nextIndex;
    const url = trackUrl(nextIndex);
    if (deck.src.endsWith(url)) return;
    deck.src = url;
    deck.load();
  }

  /** Pops the next weighted slot, avoiding an immediate repeat at bag edges. */
  drawNextIndex() {
    if (this.bag.length === 0) {
      this.bag = buildWeightedBag();
      if (this.bag.length > 1 && this.bag[this.bag.length - 1] === this.index) {
        const swapAt = Math.floor(Math.random() * (this.bag.length - 1));
        [this.bag[swapAt], this.bag[this.bag.length - 1]] =
          [this.bag[this.bag.length - 1], this.bag[swapAt]];
      }
    }
    return this.bag.pop() ?? this.index;
  }

  /** @param {boolean} enabled */
  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    try {
      window.localStorage.setItem(MUSIC_ENABLED_KEY, this.enabled ? '1' : '0');
    } catch {
      // Storage can be unavailable in private mode.
    }
    if (!this.enabled) {
      this.persist(true);
      if (this.fadeTimer) clearInterval(this.fadeTimer);
      this.fadeTimer = null;
      this.fading = false;
      this.decks.forEach((deck) => {
        deck.pause();
      });
      this.levels = [0, 0];
      this.syncVolume();
      return;
    }
    this.start().catch(() => {});
  }

  persist(force = false) {
    if (!this.started || !this.current()) return;
    const now = Date.now();
    if (!force && now - this.lastPersistAt < 1000) return;
    this.lastPersistAt = now;
    writeMusicState(this.index, this.current().currentTime || 0);
  }

  /**
   * @param {HTMLAudioElement} deck
   * @returns {Promise<void>}
   */
  waitForMetadata(deck) {
    if (deck.readyState >= 1) return Promise.resolve();
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        deck.removeEventListener('loadedmetadata', finish);
        deck.removeEventListener('error', finish);
        clearTimeout(timer);
        resolve(undefined);
      };
      const timer = setTimeout(finish, 2000);
      deck.addEventListener('loadedmetadata', finish);
      deck.addEventListener('error', finish);
    });
  }

  /**
   * @param {HTMLAudioElement} deck
   * @returns {Promise<void>}
   */
  async restorePendingTime(deck) {
    const time = this.pendingTime;
    this.pendingTime = 0;
    if (!time) return;
    await this.waitForMetadata(deck);
    const duration = Number.isFinite(deck.duration) ? deck.duration : 0;
    deck.currentTime = duration > 0
      ? Math.min(time, Math.max(0, duration - 0.5))
      : time;
  }

  async start() {
    if (!this.enabled) return true;
    if (typeof Audio === 'undefined') return false;
    this.ensureDecks();
    this.syncVolume();
    if (this.started) {
      if (this.current().paused) {
        await this.current().play().catch(() => {});
      }
      return true;
    }

    const deck = this.current();
    const pendingTime = this.pendingTime;
    if (!deck.src) {
      deck.src = trackUrl(this.index);
      deck.load();
    }
    await this.restorePendingTime(deck);
    this.levels = [1, 0];
    this.syncVolume();
    try {
      await deck.play();
    } catch {
      // Autoplay was blocked. Keep the saved seek target for the first user
      // gesture instead of starting the track from zero.
      this.pendingTime = pendingTime;
      this.levels = [0, 0];
      this.syncVolume();
      return false;
    }
    this.started = true;
    this.persist(true);
    this.prepareNext();
    this.startTicker();
    return true;
  }

  startTicker() {
    if (this.tickTimer) return;
    this.tickTimer = setInterval(() => {
      if (!this.started || this.fading) return;
      const deck = this.current();
      if (!deck || deck.paused || !Number.isFinite(deck.duration)) return;
      this.persist();
      if (deck.duration - deck.currentTime <= MUSIC_CROSSFADE_SECONDS) {
        this.crossfadeNext();
      }
    }, TICK_MS);
  }

  async crossfadeNext() {
    if (this.fading || !this.started) return;
    const current = this.current();
    const next = this.nextDeck();
    if (!current || !next) return;
    const nextIndex = this.preparedIndex ?? this.drawNextIndex();
    this.preparedIndex = null;
    this.fading = true;
    next.src = trackUrl(nextIndex);
    next.currentTime = 0;
    next.volume = 0;
    try {
      await next.play();
    } catch {
      this.fading = false;
      return;
    }

    const from = this.active;
    const to = 1 - this.active;
    const start = performance.now();
    const span = MUSIC_CROSSFADE_SECONDS * 1000;
    if (this.fadeTimer) clearInterval(this.fadeTimer);
    this.fadeTimer = setInterval(() => {
      const p = Math.min(1, (performance.now() - start) / span);
      this.levels[from] = 1 - p;
      this.levels[to] = p;
      this.syncVolume();
      if (p < 1) return;

      if (this.fadeTimer) clearInterval(this.fadeTimer);
      this.fadeTimer = null;
      current.pause();
      current.currentTime = 0;
      this.active = to;
      this.index = nextIndex;
      this.levels = [0, 0];
      this.levels[this.active] = 1;
      this.syncVolume();
      this.fading = false;
      this.persist(true);
      this.prepareNext();
    }, FADE_STEP_MS);
  }
}

export const music = new MusicPlayer();

// Share the existing mute/volume settings with the music decks.
audio.onChange = () => music.syncVolume();

export function armMusicOnGesture() {
  if (typeof document === 'undefined') return;
  const start = async () => {
    const ok = await music.start();
    if (!ok) return;
    document.removeEventListener('pointerdown', start);
    document.removeEventListener('keydown', start);
  };
  document.addEventListener('pointerdown', start);
  document.addEventListener('keydown', start);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && music.started) {
      music.start().catch(() => {});
    } else if (document.visibilityState === 'hidden') {
      music.persist(true);
    }
  });
  window.addEventListener('pagehide', () => music.persist(true));
  window.addEventListener('beforeunload', () => music.persist(true));
}
