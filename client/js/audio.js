// Stage 6b: WebAudio sound synthesis. One shared AudioContext, no audio files.

const VOLUME_KEY = 'audio_volume';
const MUTED_KEY = 'audio_muted';

// v0.19: sampled weapon SFX. Firearm recordings are CCO (OpenGameArt "The
// Free Firearm Sound Library"); reloads are CCO ("Gun reload sounds").
// Runtime files are trimmed mono MP3s, produced by scripts/gen_weapon_sfx.py.
const WEAPON_SFX_DIR = '/assets/audio/sfx/weapons';
// v0.69: melee impacts from "Darkworld Audio - Survival Effects" (royalty-free,
// no attribution required). Punches cover beast bites and blades; axes and
// hammers match the player's melee item tags.
const MELEE_SFX_DIR = '/assets/audio/sfx/melee';
const MELEE_SFX_NAMES = [
  'punch1', 'punch2', 'punch3', 'punch4',
  'axe1', 'axe2', 'axe3', 'axe4',
  'hammer1', 'hammer2', 'hammer3',
];
const WEAPON_SFX_NAMES = [
  'pistol',
  'rifle',
  'carbine',
  'smg',
  'sniper',
  'shotgun',
  'mg',
  'reload_pistol',
  'reload_rifle',
  'reload_shotgun',
];

/** @typedef {{ category?: string, tags?: string[], id?: string }} WeaponSfxInfo */

/**
 * Pick a firearm sample from category + item tags. Pure so tests can check the
 * mapping without an AudioContext.
 * @param {WeaponSfxInfo | null | undefined} info
 * @returns {string | null}
 */
export function weaponFireSound(info) {
  if (!info) return null;
  const tags = Array.isArray(info.tags) ? info.tags : [];
  const category = info.category ?? '';
  // v0.37: launchers, Gauss and energy weapons have their own synthesized
  // profiles. They used to fall through to the machine-gun sample.
  if (tags.includes('launcher') || tags.includes('rocket')) return 'rocket';
  if (tags.includes('gauss')) return 'gauss';
  if (category === 'flare' || tags.includes('flare')) return 'flare';
  if (category === 'energy' || tags.includes('energy')) {
    return /plasma/i.test(info.id ?? '') ? 'plasma' : 'laser';
  }
  if (tags.includes('shotgun')) return 'shotgun';
  if (category === 'sniper' || tags.includes('sniper')) return 'sniper';
  if (category === 'heavy' || tags.includes('machine_gun')) return 'mg';
  if (tags.includes('smg')) return 'smg';
  if (
    info.id &&
    /^(m4|m16|ar15|ar-15|hk416|g36|famas|scar|acr)/i.test(info.id)
  ) {
    return 'carbine';
  }
  if (tags.includes('rifle')) return 'rifle';
  if (category === 'light' || tags.includes('pistol')) return 'pistol';
  if (category === 'medium') return 'rifle';
  return null;
}

/**
 * Pick a melee impact sample from the weapon's tags. Pure so tests can pin the
 * mapping without an AudioContext.
 * @param {{ category?: string, tags?: string[], id?: string } | null | undefined} info
 * @param {() => number} [random]
 * @returns {string}
 */
export function meleeImpactSound(info, random = Math.random) {
  const tags = Array.isArray(info?.tags) ? info.tags : [];
  /** @type {(names: string[]) => string} */
  const pick = (names) => {
    const roll = Math.max(0, Math.min(0.999999, random()));
    return names[Math.floor(roll * names.length)];
  };
  if (tags.includes('axe')) return pick(['axe1', 'axe2', 'axe3', 'axe4']);
  if (tags.includes('blunt')) return pick(['hammer1', 'hammer2', 'hammer3']);
  return pick(['punch1', 'punch2', 'punch3', 'punch4']);
}

/**
 * Reload samples are coarser: pistols, long guns and shotguns.
 * @param {{ category?: string, tags?: string[] } | null | undefined} info
 * @returns {string | null}
 */
export function weaponReloadSound(info) {
  if (!info) return null;
  const tags = Array.isArray(info.tags) ? info.tags : [];
  const category = info.category ?? '';
  if (
    tags.includes('launcher') ||
    tags.includes('rocket') ||
    tags.includes('gauss') ||
    tags.includes('energy') ||
    category === 'energy'
  ) {
    return 'reload_rifle';
  }
  if (tags.includes('shotgun')) return 'reload_shotgun';
  if (category === 'light' || tags.includes('pistol')) return 'reload_pistol';
  if (
    category === 'medium' ||
    category === 'heavy' ||
    category === 'sniper' ||
    tags.includes('rifle') ||
    tags.includes('smg') ||
    tags.includes('machine_gun') ||
    tags.includes('sniper')
  ) {
    return 'reload_rifle';
  }
  return null;
}

function readVolume() {
  try {
    const raw = window.localStorage.getItem(VOLUME_KEY);
    const value = raw === null ? 0.5 : Number(raw);
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0.5;
  } catch {
    return 0.5;
  }
}

function readMuted() {
  try {
    return window.localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export class AudioSynth {
  constructor() {
    /** @type {AudioContext | null} */
    this.ctx = null;
    /** @type {GainNode | null} */
    this.master = null;
    this.enabled = false;
    this.volume = readVolume();
    this.muted = readMuted();
    // Optional listener used by the music player to share the same mute/volume.
    /** @type {(() => void) | null} */
    this.onChange = null;
    /** @type {Map<string, AudioBuffer>} */
    this.sfxBuffers = new Map();
    this.sfxLoading = false;
  }

  init() {
    if (this.enabled) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctor =
      window.AudioContext ||
      /** @type {typeof AudioContext | undefined} */ (
        /** @type {any} */ (window).webkitAudioContext
      );
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.master.connect(this.ctx.destination);
    this.enabled = true;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.onChange?.();
    void this.preloadWeaponSfx();
  }

  async preloadWeaponSfx() {
    const ctx = this.ctx;
    if (this.sfxLoading || !ctx) return;
    this.sfxLoading = true;
    await Promise.all(
      [...WEAPON_SFX_NAMES, ...MELEE_SFX_NAMES].map(async (name) => {
        const dir = MELEE_SFX_NAMES.includes(name) ? MELEE_SFX_DIR : WEAPON_SFX_DIR;
        try {
          const res = await fetch(`${dir}/${name}.mp3`);
          if (!res.ok) return;
          const buffer = await res.arrayBuffer();
          const decoded = await ctx.decodeAudioData(buffer);
          this.sfxBuffers.set(name, decoded);
        } catch {
          // A missing sample is not fatal: playWeaponFire and playMeleeImpact
          // fall back to synth.
        }
      }),
    );
    this.sfxLoading = false;
  }

  /** @param {number | string} v */
  setVolume(v) {
    const value = Number(v);
    this.volume = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
    try {
      window.localStorage.setItem(VOLUME_KEY, String(this.volume));
    } catch {
      // Storage can be unavailable in private mode; sound still works.
    }
    this.applyGain();
  }

  /** @param {boolean} muted */
  setMuted(muted) {
    this.muted = Boolean(muted);
    try {
      window.localStorage.setItem(MUTED_KEY, this.muted ? '1' : '0');
    } catch {
      // See setVolume().
    }
    this.applyGain();
  }

  toggleMuted() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  isMuted() {
    return this.muted;
  }

  applyGain() {
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume;
    this.onChange?.();
  }

  ready() {
    return this.enabled && !this.muted && this.ctx !== null && this.master !== null;
  }

  /**
   * @param {{ wave?: string, from: number, to?: number, duration?: number, delay?: number, gain?: number }} params
   */
  tone({ wave = 'sine', from, to = from, duration = 0.1, delay = 0, gain = 0.2 }) {
    if (!this.ready()) return;
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = /** @type {OscillatorType} */ (wave);
    osc.frequency.setValueAtTime(from, start);
    if (to !== from) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + duration);
    }
    amp.gain.setValueAtTime(0.001, start);
    amp.gain.linearRampToValueAtTime(gain, start + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(amp).connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  /**
   * @param {{ duration?: number, freq?: number, filterType?: string, gain?: number, delay?: number }} params
   */
  noise({ duration = 0.1, freq = 1000, filterType = 'lowpass', gain = 0.2, delay = 0 }) {
    if (!this.ready()) return;
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const start = ctx.currentTime + delay;
    const frames = Math.ceil(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = Math.random() * 2 - 1;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = /** @type {BiquadFilterType} */ (filterType);
    filter.frequency.value = freq;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(gain, start);
    amp.gain.exponentialRampToValueAtTime(0.001, start + duration);
    source.connect(filter).connect(amp).connect(master);
    source.start(start);
    source.stop(start + duration);
  }

  /**
   * Play a preloaded weapon sample, or return false when unavailable.
   * @param {string | null | undefined} name
   * @param {number} [gain]
   * @returns {boolean}
   */
  playSfx(name, gain = 0.7) {
    if (!this.ready() || !name) return false;
    const buffer = this.sfxBuffers.get(name);
    if (!buffer) return false;
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return false;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const amp = ctx.createGain();
    amp.gain.value = gain;
    source.connect(amp).connect(master);
    source.start();
    return true;
  }

  /**
   * Firearm shot. `info` is `{ category, tags }` from the equipped weapon.
   * Falls back to the old synthesized blast while samples are loading.
   */
  /** @param {WeaponSfxInfo | null | undefined} info */
  playWeaponFire(info) {
    const name = weaponFireSound(info);
    if (name && this.playSfx(name, 0.75)) return;
    if (!this.ready()) return;
    // Melee has no firearm sample. A short swipe keeps it from falling into
    // the synthesized gunshot branch.
    if (!name) {
      if (info?.category === 'melee') this.playMelee();
      return;
    }
    switch (name) {
      case 'rocket':
        // Launch thump plus a short exhaust whoosh; the boom is played when
        // the projectile lands.
        this.tone({ wave: 'sawtooth', from: 110, to: 45, duration: 0.2, gain: 0.24 });
        this.noise({ duration: 0.32, freq: 650, filterType: 'lowpass', gain: 0.2 });
        break;
      case 'laser':
        this.tone({ wave: 'sawtooth', from: 1800, to: 420, duration: 0.12, gain: 0.14 });
        this.tone({ wave: 'square', from: 900, to: 300, duration: 0.08, gain: 0.08 });
        break;
      case 'plasma':
        this.tone({ wave: 'sine', from: 320, to: 980, duration: 0.14, gain: 0.14 });
        this.noise({ duration: 0.16, freq: 1200, filterType: 'bandpass', gain: 0.1 });
        break;
      case 'gauss':
        this.noise({ duration: 0.07, freq: 3200, filterType: 'highpass', gain: 0.2 });
        this.tone({ wave: 'square', from: 1400, to: 220, duration: 0.08, gain: 0.12 });
        break;
      case 'flare':
        this.noise({ duration: 0.18, freq: 900, filterType: 'bandpass', gain: 0.16 });
        this.tone({ from: 420, to: 180, duration: 0.16, gain: 0.1 });
        break;
      default:
        this.noise({ duration: 0.12, freq: 1400, filterType: 'lowpass', gain: 0.22 });
        this.tone({ wave: 'square', from: 160, to: 70, duration: 0.08, gain: 0.12 });
        break;
    }
  }

  /** Rocket/grenade impact. The caller delays this until the projectile lands. */
  playExplosion() {
    if (!this.ready()) return;
    this.noise({ duration: 0.6, freq: 180, filterType: 'lowpass', gain: 0.42 });
    this.tone({ from: 78, to: 28, duration: 0.5, gain: 0.3 });
    this.tone({ wave: 'square', from: 140, to: 40, duration: 0.16, gain: 0.14 });
    this.noise({ duration: 0.22, freq: 2400, filterType: 'highpass', gain: 0.08 });
  }

  /** Flare pop: bright crack plus a short sizzle, not a rocket boom. */
  playFlareBurst() {
    if (!this.ready()) return;
    this.noise({ duration: 0.16, freq: 2600, filterType: 'highpass', gain: 0.18 });
    this.tone({ from: 900, to: 320, duration: 0.2, gain: 0.12 });
    this.noise({ duration: 0.35, freq: 700, filterType: 'bandpass', gain: 0.08 });
  }

  /** Small impact tick for a laser/plasma/Gauss hit on the ground. */
  playImpact(kind = 'bullet') {
    if (!this.ready()) return;
    if (kind === 'laser') {
      this.noise({ duration: 0.1, freq: 3000, filterType: 'highpass', gain: 0.12 });
      this.tone({ from: 1200, to: 300, duration: 0.08, gain: 0.08 });
    } else if (kind === 'plasma') {
      this.tone({ from: 220, to: 90, duration: 0.12, gain: 0.12 });
      this.noise({ duration: 0.14, freq: 1400, filterType: 'bandpass', gain: 0.1 });
    } else if (kind === 'gauss') {
      this.noise({ duration: 0.06, freq: 3600, filterType: 'highpass', gain: 0.14 });
    } else {
      this.noise({ duration: 0.05, freq: 1800, filterType: 'highpass', gain: 0.06 });
    }
  }

  /** Reload foley by weapon class, with the synthesized clicks as fallback. */
  /** @param {WeaponSfxInfo | null | undefined} info */
  playWeaponReload(info) {
    const name = weaponReloadSound(info);
    if (this.playSfx(name, 0.55)) return;
    this.playReload();
  }

  /** Short swing/whoosh for melee attacks without a firearm sample. */
  playMelee() {
    if (!this.ready()) return;
    this.noise({ duration: 0.12, freq: 620, filterType: 'bandpass', gain: 0.1 });
    this.tone({ wave: 'sawtooth', from: 180, to: 80, duration: 0.08, gain: 0.05 });
  }

  /**
   * Melee impact when a bite, blade, axe or blunt weapon lands. The samples
   * average ~11 dB hotter than the weapon recordings, so they sit at 0.28.
   * @param {{ category?: string, tags?: string[], id?: string } | null | undefined} info
   */
  playMeleeImpact(info) {
    if (this.playSfx(meleeImpactSound(info), 0.28)) return;
    this.playHit();
  }

  playHit() {
    this.tone({ wave: 'square', from: 120, duration: 0.1, gain: 0.22 });
    this.noise({ duration: 0.1, freq: 900, filterType: 'bandpass', gain: 0.18 });
  }

  playMiss() {
    this.tone({ from: 400, to: 200, duration: 0.15, gain: 0.12 });
  }

  playCrit() {
    this.tone({ wave: 'square', from: 200, duration: 0.1, gain: 0.18 });
    this.tone({ wave: 'square', from: 400, duration: 0.1, delay: 0.1, gain: 0.18 });
  }

  playDeath() {
    this.noise({ duration: 0.5, freq: 180, gain: 0.3 });
    this.tone({ from: 60, duration: 0.5, gain: 0.18 });
  }

  playHeal() {
    this.tone({ from: 600, to: 800, duration: 0.3, gain: 0.14 });
  }

  playReload() {
    this.tone({ wave: 'square', from: 800, duration: 0.05, gain: 0.12 });
    this.tone({ wave: 'square', from: 800, duration: 0.05, delay: 0.09, gain: 0.12 });
  }

  playVictory() {
    for (const [i, freq] of [261, 330, 392].entries()) {
      this.tone({ from: freq, duration: 0.3, delay: i * 0.15, gain: 0.16 });
    }
  }

  playDefeat() {
    this.tone({ from: 330, duration: 0.25, gain: 0.16 });
    this.tone({ from: 261, duration: 0.25, delay: 0.25, gain: 0.16 });
  }

  playStance() {
    this.tone({ wave: 'square', from: 600, duration: 0.05, gain: 0.12 });
  }

  // Cash register: mechanical clunk, bell ding and a short coin jingle.
  playSale() {
    this.tone({ wave: 'square', from: 220, to: 90, duration: 0.06, gain: 0.12 });
    this.noise({ duration: 0.05, freq: 2400, filterType: 'highpass', gain: 0.07 });
    this.tone({ from: 1568, duration: 0.16, delay: 0.04, gain: 0.14 });
    this.tone({ from: 2093, duration: 0.22, delay: 0.08, gain: 0.1 });
    this.tone({ from: 3136, duration: 0.12, delay: 0.1, gain: 0.05 });
  }

  // Purchase: two coin clinks and a soft low thud when the tags leave.
  playBuy() {
    this.tone({ from: 2100, duration: 0.07, gain: 0.1 });
    this.tone({ from: 2600, duration: 0.07, delay: 0.06, gain: 0.08 });
    this.noise({ duration: 0.05, freq: 3200, filterType: 'highpass', gain: 0.05 });
    this.tone({ wave: 'sine', from: 130, duration: 0.12, delay: 0.03, gain: 0.08 });
  }

  // v1.10: gentle two-note ding-ding when a quest is accepted.
  playQuestAccept() {
    this.tone({ wave: 'sine', from: 784, duration: 0.16, gain: 0.11 });
    this.tone({ wave: 'sine', from: 1047, duration: 0.22, delay: 0.13, gain: 0.1 });
  }

  // v1.10: short warm rising arpeggio for turning a quest in.
  playQuestComplete() {
    const notes = [523, 659, 784, 1047];
    notes.forEach((freq, index) => {
      this.tone({
        wave: 'triangle',
        from: freq,
        duration: 0.2,
        delay: index * 0.11,
        gain: 0.09,
      });
    });
    this.tone({ wave: 'sine', from: 1568, duration: 0.25, delay: 0.4, gain: 0.05 });
  }
}

export const audio = new AudioSynth();

// Browsers only allow an AudioContext after a user gesture. Arm both pointer
// and keyboard gestures once at startup; init() itself is idempotent.
export function armAudioOnGesture() {
  if (typeof document === 'undefined') return;
  const start = () => {
    audio.init();
    document.removeEventListener('pointerdown', start);
    document.removeEventListener('keydown', start);
  };
  document.addEventListener('pointerdown', start);
  document.addEventListener('keydown', start);
}
