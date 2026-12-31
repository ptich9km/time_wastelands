// Stage 6b: battle screen — WebSocket actions, delta log, animations, sound
// and the full result overlay.

import {
  GATHER_CURSOR_FRAME_MS,
  gatherCursorCss,
  gatherCursorPreloadUrls,
  gatherCursorState,
} from '../battle/gather-cursor.js';
import { t, getLang } from '../i18n.js';
import { audio } from '../audio.js';
import { characterPortrait, itemIcon } from '../icons.js';
import {
  getAbilities,
  getBattle,
  getBattleHighlight,
  getCharacter,
  getInventory,
  getWorld,
  postBattleActions,
  postBattleSkip,
  postBattleTimeout,
} from '../api.js';
import { hexRender } from '../battle/hex-render.js';
import { terrainPalette } from '../battle/terrain.js';
import { battleBackgroundUrl } from '../battle/backgrounds.js';
import { PLAYER_MOVE_MS, mirrorsFacing } from '../battle/player-sprites.js';
import { bossArt, bossClipFromEntry, bossClipPriority } from '../battle/boss-sprites.js';
import { robotArt } from '../battle/robot-sprites.js';
import { mobArt, mobClipFromEntry } from '../battle/mob-sprites.js';
import { effectProfile, weaponEffectKind } from '../battle/weapon-effects.js';
import { preloadVfxSprites } from '../battle/vfx-sprites.js';
import {
  ARMOR_ANGLE_MULT,
  buildPath,
  getArmorAngle,
  hexDistance,
  hexToPixel,
} from '../battle/hex.js';
import { showBattleResult } from './battle-result.js';
import { statBuffed, statDebuffed } from '../item-stats.js';


/**
 * @typedef {object} BattleHex
 * @property {number} q
 * @property {number} r
 */

/**
 * @typedef {object} BattleEffect
 * @property {string} id
 * @property {string} kind
 * @property {number} ttlRounds
 * @property {Record<string, any>} [payload]
 */

/**
 * @typedef {object} BattlePendingAbility
 * @property {string} id
 * @property {string} nameKey
 * @property {BattleHex} targetHex
 * @property {string} [targetId]
 * @property {number} [radius]
 * @property {number} resolveRound
 * @property {boolean} [harmless]
 * @property {boolean} [explosive]
 * @property {string} [source]
 * @property {string} [itemId]
 * @property {'circle' | 'line'} [shape]
 * @property {BattleHex[]} [path]
 * @property {BattleHex[]} [axis]
 * @property {number} [width]
 */

/**
 * @typedef {object} BattleParticipant
 * @property {string} id
 * @property {'player' | 'mob'} kind
 * @property {string} refId
 * @property {string} [spriteId]
 * @property {BattleHex} hex
 * @property {string} position
 * @property {number} facing
 * @property {number} hp
 * @property {number} hpMax
 * @property {Record<string, { hp: number, hpMax: number }>} zoneHp
 * @property {number} ap
 * @property {number} apMax
 * @property {BattleEffect[]} effects
 * @property {Record<string, any>} equipment
 * @property {number} [weaponCharges]
 * @property {{ current: number, max: number, base: number, accuracy?: number, magazine?: number, range?: number }} [weaponCondition]
 * @property {number} [ammoReserve]
 * @property {number} [ammoTotal]
 * @property {number} [ammoBonus]
 * @property {number} [ammoPenBonus]
 * @property {string} [ammoChoiceId]
 * @property {Record<string, number>} [ammoPoolsByItem]
 * @property {{ itemId: string, nameKey: string, ammoType: string, rounds: number, damageBonus?: number, penBonus?: number }[]} [ammoChoices]
 * @property {number} [mobLevel]
 * @property {number} [level]
 * @property {string} [mobNameKey]
 * @property {string} [characterName]
 * @property {string} [gender]
 * @property {boolean} [isHuman]
 * @property {boolean} [isElite]
 * @property {boolean} [isGolden]
 * @property {string} [side]
 * @property {boolean} [turnDone]
 * @property {string} [disconnectedAt]
 * @property {number} [escapeProgress]
 * @property {number} [psi]
 * @property {number} [psiMax]
 * @property {Record<string, number>} [abilityCooldowns]
 * @property {BattlePendingAbility} [pendingAbility]
 * @property {BattlePendingAbility[]} [pendingAbilities]
 * @property {number} [bossPhase]
 * @property {string} [armorClass]
 * @property {number} [setArmorFlat]
 * @property {number} [armorBonusFlat]
 * @property {BattleHex[]} [movePath]
 * @property {number} [moveSeq]
 */

/**
 * @typedef {object} BattleLogEntry
 * @property {number} round
 * @property {string} actor
 * @property {string} type
 * @property {string} text
 * @property {Record<string, any>} [meta]
 * @property {string} [createdAt]
 */

/**
 * @typedef {object} BattleStateData
 * @property {string} id
 * @property {number} round
 * @property {string} status
 * @property {string} phase
 * @property {{ width: number, height: number, obstacles: any[] }} map
 * @property {BattleParticipant[]} participants
 * @property {any[]} [areas]
 * @property {any[]} [crates]
 * @property {any[]} [forageables]
 * @property {string[]} turnOrder
 * @property {string} currentActorId
 * @property {BattleLogEntry[]} log
 * @property {Record<string, any>} context
 * @property {Record<string, number>} [apCosts]
 * @property {{ current: number, max: number, regenPerRound: number }} [healLimit]
 * @property {string} [result]
 */

/**
 * @typedef {object} BattleEffects
 * @property {any[]} hits
 * @property {BattleParticipant[]} deaths
 * @property {BattleParticipant[]} heals
 * @property {BattleParticipant[]} stances
 * @property {BattleParticipant[]} moves
 * @property {BattleParticipant[]} misses
 * @property {boolean} playerFire
 * @property {boolean} playerItem
 * @property {BattleParticipant | null} playerAttack
 * @property {{ id: string, clip: string }[]} bossClips
 * @property {{ id: string, clip: string }[]} robotClips
 * @property {{ id: string, clip: string }[]} mobClips
 * @property {boolean} reload
 * @property {any[]} shots
 * @property {any[]} blasts
 * @property {{ hex: BattleHex, school: string }[]} casts
 * @property {{ hex: BattleHex, text: string }[]} loot
 */

/**
 * @typedef {object} BattleOptions
 * @property {any} [character]
 * @property {number} [characterId]
 * @property {string} [keepTarget]
 * @property {(locationId: string) => void} [onAbandoned]
 * @property {(info: any) => void} [onDungeonReturn]
 * @property {() => void} [onDungeonFailed]
 * @property {() => void} [onMissionReturn]
 * @property {() => void} [onMissionFailed]
 * @property {(participant: BattleParticipant) => string} [weaponKindFor]
 */

/**
 * @typedef {object} WeaponInfo
 * @property {string} id
 * @property {any} item
 * @property {any} baseItem
 * @property {number} inventoryId
 * @property {number} burst
 * @property {string} category
 * @property {string} nameKey
 * @property {string[]} tags
 */

/**
 * @typedef {object} BattleUi
 * @property {BattleStateData | null} state
 * @property {ReturnType<typeof hexRender> | null} mapView
 * @property {boolean} initialCentered
 * @property {string} mode
 * @property {BattleHex | null} selected
 * @property {Set<string> | null} reachable
 * @property {{ key: string, set: Set<string> } | null} reach
 * @property {string | null} reachPending
 * @property {any} los
 * @property {string | null} pendingTarget
 * @property {'head'|'torso'|'arms'|'legs'} aimZone
 * @property {any} throwItem
 * @property {any} throwTarget
 * @property {string | null} abilityId
 * @property {any} abilityTarget
 * @property {boolean} tactical
 * @property {any[]} plan
 * @property {boolean} busy
 * @property {any} rewards
 * @property {{ lastLength: number, dirty: boolean, filter: string }} logView
 * @property {any[]} inventory
 * @property {string} ammoSignature
 * @property {Map<string, number>} deathRounds
 */

const RECONNECT_DELAY_MS = 2000;
const MAX_RECONNECTS = 5;
const ACTION_TIMEOUT_MS = 10_000;
// Let the last hit / death animation, projectile flight and blast ring play
// before the full-screen result overlay covers the map. A rocket needs ~430 ms
// of flight plus a ~750 ms blast, so 900 ms cut the explosion in half.
const RESULT_DELAY_MS = 1400;
const LOG_LIMIT = 20;
/** @param {number} ms */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** @type {Record<string, string>} */
const POSITION_ICON = { stand: '🧍', crouch: '🧎', run: '🏃', cover: '🛡️' };
const STANCE_CYCLE = ['stand', 'crouch', 'cover', 'run'];
const ZONES = ['head', 'torso', 'arms', 'legs'];
/** @type {Record<string, string>} */
const EFFECT_KEYS = {
  arm_broken: 'battle.effect.arm_broken',
  leg_broken: 'battle.effect.leg_broken',
  concussion: 'battle.effect.concussion',
  energy_overheat: 'battle.effect.overheat',
  suppressed: 'battle.effect.suppressed',
  mob_ability_warcry: 'battle.effect.warcry',
  ability_one_shot_one_death: 'battle.effect.crit_ready',
  ability_double_medkit: 'battle.effect.heal_boost',
  ability_trench: 'battle.effect.cover',
};
// Art 49/50: status badge icons and ability cast-fx schools.
/** @type {Record<string, string>} */
const EFFECT_STATUS_ICONS = {
  burn: 'burn', poison: 'poison', bleed: 'bleed', stun: 'stun',
  smoke: 'smoke', flash: 'flash', buff: 'buff', stealth: 'stealth',
  arm_broken: 'arm_broken', leg_broken: 'leg_broken',
  concussion: 'concussion', energy_overheat: 'overheat',
  ability_one_shot_one_death: 'buff', ability_double_medkit: 'buff',
  ability_trench: 'buff', mob_ability_warcry: 'buff',
};
/** @type {Record<string, string>} */
const ABILITY_CAST_SCHOOL = {
  pyrokinesis: 'pyro', inferno: 'pyro',
  cure: 'heal', distant_cure: 'heal', restore: 'heal',
  double_medkit: 'heal', antidote: 'heal',
  psi_shield: 'shield', trench: 'shield', barricade: 'shield', sneak: 'shield',
  supernova: 'nova', blinding_ray: 'nova', psi_stun: 'nova',
  one_shot_one_death: 'nova', run: 'nova',
};
/**
 * @param {BattleEffect} effect
 * @returns {string | null}
 */
function effectStatusIcon(effect) {
  return EFFECT_STATUS_ICONS[effect.id] ?? EFFECT_STATUS_ICONS[effect.kind] ?? null;
}

/** @type {Record<string, string>} */
const SHOOT_AP_KEY = {
  light: 'shootLight',
  medium: 'shootMedium',
  heavy: 'shootHeavy',
  sniper: 'shootSniper',
  melee: 'shootMelee',
  flare: 'shootFlare',
  energy: 'shootEnergy',
};
/** @type {Record<string, number>} */
const SHOOT_AP_FALLBACK = {
  light: 8,
  medium: 10,
  heavy: 15,
  sniper: 18,
  melee: 8,
  flare: 6,
  energy: 9,
};

// The server puts the resolved apCosts into the battle state. The fallbacks
// keep a client connected to an old saved battle or a fixture working.
/**
 * @param {BattleStateData} state
 * @param {string} key
 * @param {number} fallback
 * @returns {number}
 */
function apCostOf(state, key, fallback) {
  const value = state?.apCosts?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * @param {BattleStateData} state
 * @param {string} category
 * @returns {number}
 */
function shootApOf(state, category) {
  const key = SHOOT_AP_KEY[category];
  return apCostOf(state, key, SHOOT_AP_FALLBACK[category] ?? 8);
}

/** @type {Record<string, string>} */
const EFFECT_KIND_KEYS = {
  burn: 'battle.effect.burn',
  poison: 'battle.effect.poison',
  bleed: 'battle.effect.bleed',
  stun: 'battle.effect.stun',
  smoke: 'battle.effect.smoke',
  flash: 'battle.effect.flash',
  blind: 'battle.effect.blind',
  buff: 'battle.effect.buff',
  stealth: 'battle.effect.stealth',
  panic: 'battle.effect.panic',
};

/**
 * @param {BattleParticipant} p
 * @returns {string}
 */
function participantName(p) {
  return p.kind === 'player' ? (p.characterName ?? p.id) : t(p.mobNameKey ?? '');
}

/**
 * @param {number} hp
 * @param {number} hpMax
 * @returns {string}
 */
function hpClass(hp, hpMax) {
  const ratio = hpMax > 0 ? hp / hpMax : 0;
  if (ratio > 0.5) return 'hp-high';
  if (ratio >= 0.25) return 'hp-mid';
  return 'hp-low';
}

/**
 * @param {Element | null} element
 * @param {string} className
 */
function restartClass(element, className) {
  if (!element) return;
  element.classList.remove(className);
  void element.getBoundingClientRect();
  element.classList.add(className);
  element.addEventListener('animationend', () => element.classList.remove(className), {
    once: true,
  });
}

/**
 * @param {HTMLElement} listEl
 * @param {BattleParticipant[]} participants
 * @param {string | null} [currentActorId]
 */
function renderParticipants(listEl, participants, currentActorId = null) {
  // Reuse rows across redraws so the CSS width/color transition on the HP bar
  // actually runs instead of being replaced by a brand-new element.
  const existing = new Map(
    /** @type {HTMLElement[]} */ ([...listEl.querySelectorAll('[data-participant-id]')]).map(
      (row) => [row.dataset.participantId, row],
    ),
  );
  for (const p of participants) {
    let row = existing.get(p.id);
    if (row) {
      existing.delete(p.id);
    } else {
      row = document.createElement('div');
      row.dataset.participantId = p.id;

      const name = document.createElement('span');
      name.className = 'battle-participant-name';
      const pose = document.createElement('span');
      pose.className = 'battle-participant-pose';
      const text = document.createElement('span');
      text.className = 'battle-participant-text';
      const level = document.createElement('span');
      level.className = 'battle-participant-level';
      name.append(pose, text, level);

      const bar = document.createElement('div');
      bar.className = 'hp-bar battle-hp-bar';
      const fill = document.createElement('div');
      fill.className = 'hp-bar-fill';
      const label = document.createElement('span');
      label.className = 'bar-label';
      bar.append(fill, label);

      // v1.97.1: a thin psi bar under the hp bar; hidden when the participant
      // carries no psi value.
      const psiBar = document.createElement('div');
      psiBar.className = 'hp-bar psi-bar';
      psiBar.hidden = true;
      const psiFill = document.createElement('div');
      psiFill.className = 'hp-bar-fill';
      psiBar.append(psiFill);

      const effects = document.createElement('span');
      effects.className = 'battle-participant-effects';

      row.append(name, bar, psiBar, effects);
      listEl.append(row);
    }

    row.className = `battle-participant${p.hp <= 0 ? ' dead' : ''}${
      p.isGolden ? ' golden' : ''
    }${p.side === 'player' && p.kind !== 'player' ? ' ally' : ''}${
      p.id === currentActorId ? ' current-turn' : ''}`;
    const poseEl = /** @type {HTMLElement} */ (
      row.querySelector('.battle-participant-pose')
    );
    poseEl.textContent = POSITION_ICON[p.position] ?? '';
    const textEl = /** @type {HTMLElement} */ (
      row.querySelector('.battle-participant-text')
    );
    textEl.textContent = p.isGolden
      ? `✦ ${participantName(p)}`
      : participantName(p);
    const level = p.level ?? p.mobLevel;
    const levelEl = /** @type {HTMLElement} */ (
      row.querySelector('.battle-participant-level')
    );
    levelEl.textContent = level ? t('ui.battle.level_short', { level }) : '';
    levelEl.hidden = !level;

    const bar = /** @type {HTMLElement} */ (row.querySelector('.battle-hp-bar'));
    bar.className = `hp-bar battle-hp-bar ${hpClass(p.hp, p.hpMax)}`;
    /** @type {HTMLElement} */ (
      bar.querySelector('.hp-bar-fill')
    ).style.width = `${
      p.hpMax > 0 ? Math.round((p.hp / p.hpMax) * 100) : 0
    }%`;
    /** @type {HTMLElement} */ (
      bar.querySelector('.bar-label')
    ).textContent = `${p.hp} / ${p.hpMax}`;

    // v1.97.1: psi bar for participants that expose a psi pool.
    const psiBar = /** @type {HTMLElement} */ (row.querySelector('.psi-bar'));
    const psiValue = typeof p.psi === 'number' ? p.psi : null;
    const psiMaxValue = typeof p.psiMax === 'number' ? p.psiMax : 0;
    psiBar.hidden = psiValue === null || psiMaxValue <= 0;
    if (psiValue !== null && !psiBar.hidden) {
      /** @type {HTMLElement} */ (
        psiBar.querySelector('.hp-bar-fill')
      ).style.width = `${Math.round((psiValue / psiMaxValue) * 100)}%`;
    }

    const effectsEl = /** @type {HTMLElement} */ (
      row.querySelector('.battle-participant-effects')
    );
    const seen = new Set();
    const badges = [];
    if (p.kind === 'player' && p.disconnectedAt) {
      const offline = document.createElement('span');
      offline.className = 'battle-effect-badge battle-effect-offline';
      offline.textContent = t('ui.battle.participant.offline');
      badges.push(offline);
    }
    const pendingList =
      Array.isArray(p.pendingAbilities) && p.pendingAbilities.length > 0
        ? p.pendingAbilities
        : p.pendingAbility
          ? [p.pendingAbility]
          : [];
    for (const pending of pendingList) {
      const intent = document.createElement('span');
      intent.className = 'battle-intent-badge';
      if (pending.harmless) intent.classList.add('support');
      if (pending.explosive) intent.classList.add('explosive');
      intent.textContent = `${pending.harmless ? '✚' : pending.explosive ? '✹' : '⚠'} ${t(pending.nameKey)}`;
      intent.title = t('ui.battle.intent', { ability: t(pending.nameKey) });
      badges.push(intent);
    }
    for (const effect of p.effects ?? []) {
      const key = EFFECT_KEYS[effect.id] ?? EFFECT_KIND_KEYS[effect.kind];
      if (!key || seen.has(effect.id)) continue;
      seen.add(effect.id);
      const badge = document.createElement('span');
      // The kind class drives the colour; the id class keeps special badges
      // such as energy_overheat styled. Previously only the id was emitted, so
      // smoke_grenade/molotov fell through to the grey default.
      badge.className =
        `battle-effect-badge battle-effect-${effect.kind} battle-effect-${effect.id}`;
      const statusIcon = effectStatusIcon(effect);
      if (statusIcon) {
        const icon = document.createElement('img');
        icon.className = 'battle-effect-icon';
        icon.src = `/assets/icons/status/${statusIcon}.png`;
        icon.alt = '';
        icon.setAttribute('aria-hidden', 'true');
        badge.append(icon);
      }
      const ttl = effect.ttlRounds > 0 && effect.ttlRounds < 999
        ? effect.ttlRounds
        : null;
      badge.append(document.createTextNode(t(key) ?? ''));
      if (ttl !== null) {
        badge.title = t('ui.battle.effect.ttl', { n: ttl });
        badge.dataset.ttl = String(ttl);
      }
      badges.push(badge);
    }
    effectsEl.replaceChildren(...badges);
  }
  for (const stale of existing.values()) stale.remove();
}

/**
 * @param {BattleLogEntry[]} entries
 * @returns {number | null}
 */
function parseDamage(entries) {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const entry = entries[i];
    if (entry.type !== 'hit' && entry.type !== 'crit') continue;
    const metaDamage = entry.meta?.damage;
    if (typeof metaDamage === 'number') return metaDamage;
    const match = entry.text?.match(/(\d+)/);
    if (match) return Number(match[1]);
  }
  return null;
}

// An explosion can damage several participants in one log batch. Matching the
// target name prevents every victim from showing the last victim's number.
/**
 * @param {BattleParticipant} participant
 * @param {BattleLogEntry[]} entries
 * @returns {number | null}
 */
function damageForParticipant(participant, entries) {
  const byId = entries.filter(
    (entry) =>
      (entry.type === 'hit' || entry.type === 'crit') &&
      entry.meta?.targetId === participant.id,
  );
  if (byId.length > 0) return parseDamage(byId);
  const name = participantName(participant);
  // v0.69: the mob's own attack text starts with the mob's name. Matching it
  // by name attributed the attacker's damage to the attacker itself, so a rat
  // that lost a bleed tick showed the number of its own bite over its token.
  // Fallback matching is only for entries written by another actor.
  const own = entries.filter(
    (entry) =>
      (entry.type === 'hit' || entry.type === 'crit') &&
      entry.actor !== participant.id &&
      name.length > 0 &&
      entry.text?.includes(name),
  );
  if (own.length > 0) return parseDamage(own);
  if (participant.kind === 'player') {
    return parseDamage(
      entries.filter(
        (entry) =>
          (entry.type === 'hit' || entry.type === 'crit') &&
          entry.actor !== 'player' &&
          entry.actor !== 'system',
      ),
    );
  }
  return null;
}

/**
 * @param {BattleLogEntry} entry
 * @returns {boolean}
 */
function isExplosionEntry(entry) {
  const prefix = t('battle.log.explosion_hit').split('{')[0].trim();
  return prefix.length > 0 && (entry.text ?? '').startsWith(prefix);
}

/**
 * @param {BattleLogEntry} entry
 * @returns {boolean}
 */
function isFlareEntry(entry) {
  const prefix = t('battle.log.flare_hit').split('{')[0].trim();
  return prefix.length > 0 && (entry.text ?? '').startsWith(prefix);
}

/**
 * @param {BattleLogEntry} entry
 * @param {BattleParticipant[]} participants
 * @returns {BattleParticipant | null}
 */
function targetOfEntry(entry, participants) {
  const text = entry?.text ?? '';
  const named = participants.find(
    (p) => p.kind === 'mob' && participantName(p) && text.includes(participantName(p)),
  );
  if (named) return named;
  if (entry?.actor !== 'player') {
    return participants.find((p) => p.kind === 'player') ?? null;
  }
  return participants.find((p) => p.kind === 'mob' && p.hp > 0) ?? null;
}

// Compare the last rendered state with the broadcast one. Only fresh log
// entries and HP/position deltas produce effects, so reconnects stay silent.
/**
 * Picks the atmosphere preset for a battlefield. Explicit art weather wins;
 * otherwise the terrain kind decides. Kept pure so the mapping is testable.
 * @param {string | null | undefined} biome terrain palette kind (terrain.js)
 * @param {string | null | undefined} [weather] location.art.weather
 * @returns {'rain'|'fog'|'spore'|'ash'|'dust'}
 */
export function atmosphereFor(biome, weather) {
  if (weather === 'rain') return 'rain';
  if (weather === 'fog') return 'fog';
  if (weather === 'spore_mist') return 'spore';
  if (biome === 'spore') return 'spore';
  if (biome === 'ash' || biome === 'dead_grass' || biome === 'mine') return 'ash';
  return 'dust';
}

/**
 * @param {BattleStateData | null} previous
 * @param {BattleStateData} next
 * @param {BattleOptions} [options]
 * @returns {BattleEffects}
 */
export function detectEffects(previous, next, options = {}) {
  /** @type {BattleEffects} */
  const effects = {
    hits: [],
    misses: [],
    deaths: [],
    heals: [],
    stances: [],
    moves: [],
    // v0.37: every shot becomes a projectile/tracer; every blast becomes an
    // area overlay. Kept separate from `hits` because one shot can hit several
    // participants (explosions) or none (ground fire).
    shots: [],
    blasts: [],
    casts: [],
    playerAttack: null,
    playerFire: false,
    playerItem: false,
    reload: false,
    // v0.7: one champion clip per boss participant, already resolved by
    // priority (death > phase > special > attack).
    bossClips: [],
    // v0.8: the same idea for the animated robot race. Walk is triggered by
    // hex-render from movePath/moveSeq.
    robotClips: [],
    mobClips: [],
    // v1.99.3: crate/forage loot popups, derived from fresh log entries.
    loot: [],
  };
  if (!previous) return effects;
  const fresh = next.log.slice(previous.log.length);
  const before = new Map(previous.participants.map((p) => [p.id, p]));
  // v1.99.3: crate_opened / forage_gathered carry {itemId, qty} in meta; show
  // a "+qty× item" float over the looter so the reward reads like damage does.
  for (const entry of fresh) {
    const itemId = entry.meta?.itemId;
    const qty = entry.meta?.qty;
    if (!itemId || typeof qty !== 'number') continue;
    const looter = next.participants.find((p) => p.id === entry.actor);
    const hex = looter?.hex ??
      next.participants.find((p) => p.kind === 'player' && p.hp > 0)?.hex;
    if (!hex) continue;
    effects.loot.push({ hex, text: `+${qty}× ${t(`item.${itemId}.name`)}` });
  }
  const combatEntries = fresh.filter((e) => e.type === 'hit' || e.type === 'crit');

  for (const p of next.participants) {
    const old = before.get(p.id);
    if (!old) continue;
    if (p.hp < old.hp) {
      const crit = fresh.some(
        (e) =>
          e.type === 'crit' &&
          (e.actor === p.id ||
            (p.kind === 'player' ? e.actor !== 'player' : e.text?.includes(participantName(p)))),
      );
      const explosion = fresh.some(
        (entry) =>
          (entry.type === 'hit' || entry.type === 'crit') &&
          isExplosionEntry(entry) &&
          (entry.text ?? '').includes(participantName(p)),
      );
      const flare = fresh.some(
        (entry) =>
          (entry.type === 'hit' || entry.type === 'crit') &&
          isFlareEntry(entry) &&
          (entry.text ?? '').includes(participantName(p)),
      );
      const burnEntry = fresh.find(
        (entry) => entry.meta?.burn === true && entry.meta?.targetId === p.id,
      );
      const damage =
        damageForParticipant(p, combatEntries) ??
        (typeof burnEntry?.meta?.damage === 'number' ? burnEntry.meta.damage : null);
      // v0.68: an HP drop without a matching hit/crit/burn log is an
      // influence tick (bleed/poison) or a stale delta. It used to create a
      // second floating number and a synthesized hit sound on the wrong token.
      if (damage === null && !burnEntry) continue;
      const meleeEntry = fresh.find(
        (entry) =>
          (entry.type === 'hit' || entry.type === 'crit') &&
          entry.meta?.targetId === p.id &&
          entry.meta?.melee === true,
      );
      effects.hits.push({
        participant: p,
        crit,
        explosion,
        flare,
        burn: Boolean(burnEntry),
        damage,
        melee: Boolean(meleeEntry),
        meleeActor: meleeEntry?.actor ?? null,
      });
    } else {
      // v1.58: armor can fully absorb a hit — the log still records a hit with
      // damage 0 while HP stays unchanged; show the 0 / hit animation.
      const zeroEntry = fresh.find(
        (entry) =>
          (entry.type === 'hit' || entry.type === 'crit') &&
          entry.meta?.targetId === p.id &&
          entry.meta?.damage === 0,
      );
      if (zeroEntry) {
        effects.hits.push({
          participant: p,
          crit: zeroEntry.type === 'crit',
          explosion: isExplosionEntry(zeroEntry),
          flare: isFlareEntry(zeroEntry),
          burn: false,
          damage: 0,
          melee: zeroEntry.meta?.melee === true,
          meleeActor: zeroEntry.meta?.melee === true ? (zeroEntry.actor ?? null) : null,
        });
      }
    }
    if (old.hp > 0 && p.hp <= 0) effects.deaths.push(p);
    if (p.hp > old.hp) effects.heals.push(p);
    if (p.kind === 'player' && p.position !== old.position) effects.stances.push(p);
    if (
      p.kind === 'player' &&
      old.hex &&
      (p.hex.q !== old.hex.q || p.hex.r !== old.hex.r)
    ) {
      effects.moves.push(p);
    }
  }
  for (const entry of fresh) {
    if (entry.type !== 'miss') continue;
    const target = targetOfEntry(entry, next.participants);
    if (target) effects.misses.push(target);
  }
  // The player sprite plays the shoot/melee strip when the player attacked.
  // Mob attacks never reach this branch because their log actor is a mob id.
  for (const entry of fresh) {
    if (entry.actor !== 'player' || !entry.meta?.shot) continue;
    effects.playerFire = true;
    const target = targetOfEntry(entry, next.participants);
    if (target && target.kind === 'mob') effects.playerAttack = target;
  }
  // v0.7: boss clips are derived from the same fresh log entries. Walk is
  // triggered by hex-render from movePath/moveSeq, so it is not listed here.
  for (const p of next.participants) {
    if (!bossArt(p.refId)) continue;
    const old = before.get(p.id);
    const candidates = [];
    if (old && (p.bossPhase ?? 0) > (old.bossPhase ?? 0)) candidates.push('phase');
    for (const entry of fresh) {
      if (entry.actor !== p.id) continue;
      const clip = bossClipFromEntry(entry);
      if (clip) candidates.push(clip);
    }
    let chosen = null;
    for (const clip of candidates) {
      if (!chosen || bossClipPriority(clip) > bossClipPriority(chosen)) chosen = clip;
    }
    if (old && old.hp > 0 && p.hp <= 0) chosen = 'death';
    if (chosen) effects.bossClips.push({ id: p.id, clip: chosen });
  }
  for (const p of next.participants) {
    if (!robotArt(p.refId)) continue;
    const old = before.get(p.id);
    let chosen = null;
    for (const entry of fresh) {
      if (entry.actor !== p.id) continue;
      const clip = bossClipFromEntry(entry);
      if (clip === 'attack') chosen = 'attack';
    }
    if (old && old.hp > 0 && p.hp <= 0) chosen = 'death';
    if (chosen) effects.robotClips.push({ id: p.id, clip: chosen });
  }
  for (const p of next.participants) {
    if (!mobArt(p.refId)) continue;
    const old = before.get(p.id);
    let chosen = null;
    for (const entry of fresh) {
      if (entry.actor !== p.id) continue;
      const clip = mobClipFromEntry(entry);
      if (clip === 'attack') chosen = 'attack';
    }
    if (old && old.hp > 0 && p.hp <= 0) chosen = 'death';
    if (chosen) effects.mobClips.push({ id: p.id, clip: chosen });
  }
  // v1.04: consumable use (medkit/psi kit/buff) plays the medkit pose from
  // row 5 frame 5 of the faction sheet.
  effects.playerItem = fresh.some(
    (entry) => entry.actor === 'player' && typeof entry.meta?.itemUse === 'string',
  );
  const oldPlayer = before.get('player') ?? previous.participants.find((p) => p.kind === 'player');
  const player = next.participants.find((p) => p.kind === 'player');
  if (
    oldPlayer &&
    player &&
    (player.weaponCharges ?? 0) > (oldPlayer.weaponCharges ?? 0)
  ) {
    effects.reload = true;
  }
  const weaponKindFor =
    typeof options.weaponKindFor === 'function'
      ? options.weaponKindFor
      : () => 'bullet';
  const seenBlasts = new Set();
  for (const entry of fresh) {
    const meta = entry.meta;
    if (!meta) continue;
    if (meta.shot || meta.throw || meta.laser) {
      const shooter = next.participants.find((p) => p.id === entry.actor) ?? null;
      const target = meta.targetId
        ? next.participants.find((p) => p.id === meta.targetId)
        : null;
      const to = meta.to ?? target?.hex ?? null;
      if (shooter && to) {
        const projectile =
          typeof meta.projectile === 'string' &&
          ['grenade', 'molotov', 'rocket'].includes(meta.projectile)
            ? meta.projectile
            : null;
        const kind = projectile
          ? projectile
          : meta.throw
            ? 'grenade'
            : meta.laser
              ? 'laser'
              : meta.flare
                ? 'flare'
                : meta.melee
                  ? 'melee'
                  : weaponKindFor(shooter) || 'bullet';
        effects.shots.push({
          from: shooter.hex,
          to,
          kind,
          explode: Boolean(meta.blast),
          actor: shooter.id,
          targetId: meta.targetId ?? null,
        });
      }
    }
    const blast = meta.blast;
    if (blast?.center) {
      const key = `${blast.center.q},${blast.center.r}`;
      if (!seenBlasts.has(key)) {
        seenBlasts.add(key);
        effects.blasts.push({
          center: blast.center,
          radius: blast.radius ?? 1,
          kind: blast.kind ?? 'explosion',
        });
      }
    }
  }
  const seenCasts = new Set();
  for (const entry of fresh) {
    const meta = entry.meta;
    if (!meta) continue;
    const abilityId = meta.abilityId;
    if (!abilityId || seenCasts.has(abilityId)) continue;
    const school = ABILITY_CAST_SCHOOL[abilityId];
    if (!school) continue;
    const caster = next.participants.find((p) => p.id === entry.actor) ?? null;
    const target = meta.targetId
      ? next.participants.find((p) => p.id === meta.targetId) ?? null
      : null;
    const hex = meta.center ?? target?.hex ?? caster?.hex ?? null;
    if (!hex) continue;
    seenCasts.add(abilityId);
    effects.casts.push({ hex, school });
  }
  return effects;
}

// Delta log rendering (stage 5d-fix): polling must not reset the scroll
// position. Entries carry no numeric id, so the append point is tracked by the
// number of entries already rendered.
/**
 * @param {BattleLogEntry} entry
 * @param {Map<string, string>} names
 * @returns {HTMLElement}
 */
function makeLogLine(entry, names) {
  const line = document.createElement('p');
  line.className = `battle-log-entry battle-log-${entry.type}`;
  const actorName =
    entry.actor !== 'player' && entry.actor !== 'system' ? names.get(entry.actor) : null;
  const text = actorName
    ? t('ui.battle.log.actor_mob', { mob: actorName, text: entry.text })
    : entry.text;
  line.textContent = `[${entry.round}] ${text}`;
  return line;
}

/**
 * @param {HTMLElement} logEl
 * @param {HTMLElement} logButton
 * @param {BattleLogEntry[]} log
 * @param {BattleParticipant[]} participants
 * @param {{ filter?: string, lastLength: number, dirty: boolean }} view
 */
function renderLog(logEl, logButton, log, participants, view) {
  const names = new Map((participants ?? []).map((p) => [p.id, participantName(p)]));
  const filter = view.filter ?? 'all';
  const filtered = filter === 'damage'
    ? log.filter((entry) => ['hit', 'crit', 'miss', 'heal', 'death'].includes(entry.type))
    : log;

  // A shorter log means the view belongs to another battle: start over.
  if (filtered.length < view.lastLength) {
    logEl.replaceChildren();
    view.lastLength = 0;
    view.dirty = false;
  }
  const fresh = filtered.slice(view.lastLength);
  if (fresh.length === 0) return;

  // Remember the scroll position before touching the DOM.
  const atBottom =
    logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 30;
  const firstRender = view.lastLength === 0 && logEl.childElementCount === 0;

  const fragment = document.createDocumentFragment();
  for (const entry of fresh) fragment.append(makeLogLine(entry, names));
  logEl.append(fragment);
  view.lastLength = filtered.length;

  if (atBottom || firstRender) {
    logEl.scrollTop = logEl.scrollHeight;
    view.dirty = false;
  } else {
    view.dirty = true;
  }
  // Keep the DOM bounded when following the tail; while the player is reading
  // older entries, keep everything so nothing shifts under the cursor.
  while (atBottom && logEl.childElementCount > LOG_LIMIT) {
    logEl.firstElementChild?.remove();
  }
  logButton.hidden = !view.dirty;
  // v1.97: mark the log toggle while unread entries exist and the dropdown
  // is closed.
  logEl.closest('.battle-screen')?.querySelector('[data-log-toggle]')?.classList.toggle(
    'has-new',
    view.dirty,
  );
}

/**
 * @param {HTMLElement} container
 * @param {string} battleId
 * @param {BattleOptions} [options]
 */
export async function renderBattleMap(container, battleId, options = {}) {
  preloadVfxSprites();
  const el = document.createElement('div');
  el.className = 'battle-screen';
  /** @type {Record<string, string>} */
  const BUTTON_ICONS = {
    stance_stand: 'stance_stand',
    stance_crouch: 'stance_crouch',
    stance_run: 'stance_run',
    stance_cover: 'stance_cover',
    shoot: 'battle_aim',
    ground: 'battle_move',
    flare: 'battle_flare',
    throw: 'battle_throw',
    ability: 'battle_ability',
    item: 'battle_item',
    weapon: 'battle_switch',
    reload: 'battle_reload',
    aim: 'battle_aim',
    tactical: 'battle_tactical',
    end_turn: 'battle_endturn',
  };
  // v1.97: the old bottom command panel is gone. Every command is a compact
  // 13 mm cube in the overlay dock, grouped left to right: stances, combat,
  // support, tactical. data-action values keep the shared click handler and
  // the enable/cost updater working unchanged.
  const DOCK_STATIC_SLOTS = [
    'stance_stand',
    'stance_crouch',
    'stance_run',
    'stance_cover',
    'shoot',
    'ground',
    'flare',
    'throw',
    'reload',
    'aim',
    'item',
    'weapon',
  ];
  const dockSlotBtn = (/** @type {string} */ key) =>
    `<button class="battle-qb-slot battle-btn" data-action="${key}" title="${t(
      key.startsWith('stance_')
        ? `ui.battle.stance_hint.${key.slice(7)}`
        : key === 'flare'
          ? 'ui.battle.button.flare_hint'
          : `ui.battle.button.${key}`,
    )}" aria-label="${t(`ui.battle.button.${key}`)}" disabled>${
      BUTTON_ICONS[key]
        ? `<img class="ui-icon" src="/assets/icons/ui/${BUTTON_ICONS[key]}.png" alt="">`
        : ''
    }<span class="battle-quick-name battle-btn-label">${t(`ui.battle.button.${key}`)}</span><span class="battle-btn-cost"></span></button>`;
  el.innerHTML = `
    <div class="battle-layout">
      <div class="battle-main">
        <div class="battle-map-shell">
          <div class="battle-map-wrap panel"></div>
          <!-- v0.56 L0 compositing: the layers are viewport-sized, not
               field-sized, so panning the wide field does not drag the
               vignette away. They never receive pointer events. -->
          <div class="battle-grade" aria-hidden="true">
            <div class="battle-grade-tint"></div>
            <div class="battle-atmo"><i></i><i></i></div>
            <div class="battle-vignette"></div>
            <div class="battle-grain"></div>
            <div class="battle-impact"></div>
          </div>
          <p class="battle-banner" hidden></p>
          <div class="battle-pvp-timer" hidden title="${t('ui.battle.pvp_timer_hint')}">
            <img class="battle-pvp-timer-icon" src="/assets/icons/ui/leaderboard/timer.png" alt="">
            <span class="battle-pvp-timer-label">${t('ui.battle.pvp_timer_label')}</span>
            <b class="battle-pvp-timer-value">01:00</b>
          </div>
          <div class="battle-weapon-hud">
            <div class="battle-weapon-card-art"></div>
            <div class="battle-weapon-card-info">
              <p class="battle-weapon-card-name"></p>
              <p class="battle-weapon-card-ammo">
                <span class="battle-stat battle-ammo-loaded" data-stat="magazine">
                  <i class="battle-stat-icon"></i><span class="battle-stat-value"></span>
                </span>
                <span class="battle-stat battle-ammo-reserve" data-stat="reserve_ammo">
                  <i class="battle-stat-icon"></i><span class="battle-stat-value"></span>
                </span>
              </p>
              <p class="battle-weapon-card-stats">
                <span class="battle-stat" data-stat="damage">
                  <i class="battle-stat-icon"></i><span class="battle-stat-value"></span>
                </span>
                <span class="battle-stat" data-stat="range">
                  <i class="battle-stat-icon"></i><span class="battle-stat-value"></span>
                </span>
                <span class="battle-stat" data-stat="penetration">
                  <i class="battle-stat-icon"></i><span class="battle-stat-value"></span>
                </span>
              </p>
              <p class="battle-weapon-card-condition"></p>
            </div>
            <p class="battle-weapon-card-ap"></p>
          </div>
          <!-- v1.13: body-zone picker floats beside the clicked opponent, not
               in the bottom command panel where it covered the field. -->
          <div class="battle-zones" hidden>
            <div class="battle-zone-list">
              ${ZONES.map(
                (zone) =>
                  `<button class="btn btn-secondary battle-zone-btn" type="button" data-zone="${zone}" title="${t(
                    `ui.battle.zone.${zone}`,
                  )}" aria-label="${t(`ui.battle.zone.${zone}`)}"><img class="battle-zone-art" src="/assets/icons/actions/zone_${zone}.png" alt=""><span class="battle-zone-label">${t(
                    `ui.battle.zone.${zone}`,
                  )}</span></button>`,
              ).join('')}
            </div>
            <button class="btn battle-zone-cancel" type="button" data-zone="cancel" title="${t('ui.battle.button.close')}" aria-label="${t('ui.battle.button.close')}">×</button>
          </div>
        </div>
        <!-- v1.97: the command dock is an overlay pinned to the bottom edge of
             the field (WoW-style); the battlefield fills the whole screen. -->
        <div class="battle-dock">
          <p class="battle-error" hidden></p>
          <div class="battle-items" hidden></div>
          <p class="battle-hint"></p>
          <div class="battle-plan" hidden>
            <div class="battle-plan-head">
              <span class="battle-plan-title"></span>
              <span class="battle-plan-total"></span>
              <button class="btn btn-secondary battle-plan-clear" type="button"></button>
            </div>
            <div class="battle-plan-list"></div>
          </div>
          <div class="battle-buttons">
            <div class="battle-quickbar">
              <div class="battle-qb-group">
                ${[1, 2, 3, 4, 5, 6]
                  .map(
                    (slot) => `
                <button class="battle-quick-slot" type="button" data-quick-slot="${slot}" disabled>
                  <span class="battle-quick-key">${slot}</span>
                  <span class="battle-quick-icon"></span>
                  <span class="battle-quick-name"></span>
                  <span class="battle-quick-meta"></span>
                </button>`,
                  )
                  .join('')}
              </div>
              <div class="battle-qb-group">${DOCK_STATIC_SLOTS.slice(0, 4).map(dockSlotBtn).join('')}</div>
              <div class="battle-qb-group">${DOCK_STATIC_SLOTS.slice(4, 8).map(dockSlotBtn).join('')}</div>
              <div class="battle-qb-group">${DOCK_STATIC_SLOTS.slice(8, 12).map(dockSlotBtn).join('')}</div>
              <div class="battle-qb-group">
                <button class="battle-quick-slot" type="button" data-quick-slot="7" disabled>
                  <span class="battle-quick-key">7</span>
                  <span class="battle-quick-icon"></span>
                  <span class="battle-quick-name"></span>
                  <span class="battle-quick-meta"></span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="battle-side">
        <div class="panel battle-character-card">
          <div class="battle-character-body">
            <div class="battle-character-portrait"></div>
            <div class="battle-character-info">
              <p class="battle-character-name"></p>
              <p class="battle-character-stance"></p>
            </div>
          </div>
          <div class="battle-character-vitals">
            <div class="battle-vital battle-vital-hp">
              <span class="battle-character-hp-label"></span>
              <div class="battle-vital-bar"><i class="battle-character-hp-fill battle-hp-fill"></i></div>
            </div>
            <div class="battle-vital battle-vital-psi">
              <span class="battle-character-psi-label"></span>
              <div class="battle-vital-bar"><i class="battle-character-psi-fill battle-psi-fill"></i></div>
            </div>
            <div class="battle-vital battle-vital-ap">
              <span class="battle-character-ap-label"></span>
              <div class="battle-vital-bar"><i class="battle-character-ap-fill"></i></div>
            </div>
          </div>
          <label class="battle-character-ammo">
            <img class="battle-stat-icon" src="/assets/icons/ui/caliber.png" alt="">
            <select class="battle-ammo-select"></select>
          </label>
          <div class="battle-character-actions">
            <button class="battle-mute-btn battle-card-tool battle-card-tactical" type="button" data-action="tactical" title="${t('ui.battle.button.tactical')}" aria-label="${t('ui.battle.button.tactical')}"><img class="battle-mute-icon" src="/assets/icons/ui/battle_tactical.png" alt=""></button>
            <button class="battle-mute-btn" type="button" title="${t('ui.battle.button.mute')}"><img class="battle-mute-icon" alt=""></button>
            <button class="btn btn-secondary battle-skip-btn" hidden><img class="ui-icon" src="/assets/icons/ui/skip_turn.png" alt="">${t('ui.battle.button.skip')}</button>
          </div>
        </div>
        <!-- v1.97: the side cards float over the battlefield. The participants
             list is always visible; the log opens from the card button. -->
        <div class="battle-log-toggle-wrap">
          <button class="battle-log-toggle" type="button" data-log-toggle title="${t('ui.battle.log')}" aria-label="${t('ui.battle.log')}"><img class="battle-mute-icon" src="/assets/icons/ui/nav_feed.png" alt=""></button>
        </div>
        <div class="panel battle-team-panel">
          <div class="battle-team-head">
            <span class="battle-round"></span>
            <span class="battle-wave"></span>
            <span class="battle-turn"></span>
            <span class="battle-ws-status offline">
              <span class="battle-ws-dot"></span>
              <span class="battle-ws-label">${t('ui.battle.ws.offline')}</span>
            </span>
          </div>
          <p class="battle-team-title">${t('ui.battle.team.allies')}</p>
          <div class="battle-participants" data-team="player"></div>
          <p class="battle-team-divider">${t('ui.battle.team.enemies')}</p>
          <div class="battle-participants" data-team="enemy"></div>
        </div>
        <div class="panel battle-log-panel" hidden>
          <div class="battle-log-filters">
            <button class="battle-log-filter active" data-filter="all" type="button">${t('ui.battle.log.filter.all')}</button>
            <button class="battle-log-filter" data-filter="damage" type="button">${t('ui.battle.log.filter.damage')}</button>
          </div>
          <div class="battle-log-wrap">
            <div class="battle-log"></div>
            <button class="battle-log-new" hidden>${t('ui.battle.log.new_messages')}</button>
          </div>
        </div>
      </div>
    </div>
  `;
  container.replaceChildren(el);

  // The action panel stays under the map; the log lives in the bottom drawer.

  const roundEl = /** @type {HTMLElement} */ (el.querySelector('.battle-round'));
  const pvpTimerEl = /** @type {HTMLElement} */ (el.querySelector('.battle-pvp-timer'));
  const pvpTimerValueEl = /** @type {HTMLElement} */ (el.querySelector('.battle-pvp-timer-value'));
  const waveEl = /** @type {HTMLElement | null} */ (el.querySelector('.battle-wave'));
  const turnEl = /** @type {HTMLElement} */ (el.querySelector('.battle-turn'));
  const bannerEl = /** @type {HTMLElement} */ (el.querySelector('.battle-banner'));
  const mapWrap = /** @type {HTMLElement} */ (el.querySelector('.battle-map-wrap'));
  const mapShell = /** @type {HTMLElement} */ (el.querySelector('.battle-map-shell'));
  // v0.53: the participant list is a tab of the right panel, split into the
  // allied side and the enemy side.
  /** @type {{ player: HTMLElement, enemy: HTMLElement }} */
  const participantsEls = {
    player: /** @type {HTMLElement} */ (
      el.querySelector('.battle-participants[data-team="player"]')
    ),
    enemy: /** @type {HTMLElement} */ (
      el.querySelector('.battle-participants[data-team="enemy"]')
    ),
  };
  const logEl = /** @type {HTMLElement} */ (el.querySelector('.battle-log'));
  const stanceEl = /** @type {HTMLElement} */ (el.querySelector('.battle-character-stance'));
  const hintEl = /** @type {HTMLElement} */ (el.querySelector('.battle-hint'));
  const errorEl = /** @type {HTMLElement} */ (el.querySelector('.battle-error'));
  const zonesEl = /** @type {HTMLElement} */ (el.querySelector('.battle-zones'));
  const anglePreviewEl = /** @type {HTMLElement} */ (el.querySelector('.battle-angle-preview'));
  const burstPreviewEl = /** @type {HTMLElement} */ (el.querySelector('.battle-burst-preview'));
  const dodgePreviewEl = /** @type {HTMLElement} */ (el.querySelector('.battle-dodge-preview'));
  const itemsEl = /** @type {HTMLElement} */ (el.querySelector('.battle-items'));
  const buttonsEl = /** @type {HTMLElement} */ (el.querySelector('.battle-buttons'));
const planEl = /** @type {HTMLElement} */ (el.querySelector('.battle-plan'));
const planListEl = /** @type {HTMLElement} */ (el.querySelector('.battle-plan-list'));
const planTotalEl = /** @type {HTMLElement} */ (el.querySelector('.battle-plan-total'));
const planTitleEl = /** @type {HTMLElement} */ (el.querySelector('.battle-plan-title'));
const planClearEl = /** @type {HTMLButtonElement} */ (el.querySelector('.battle-plan-clear'));
  const logButton = /** @type {HTMLElement} */ (el.querySelector('.battle-log-new'));
  const logFilterButtons = /** @type {HTMLButtonElement[]} */ ([
    ...el.querySelectorAll('.battle-log-filter'),
  ]);
  const skipBtn = /** @type {HTMLElement} */ (el.querySelector('.battle-skip-btn'));
  const statusEl = /** @type {HTMLElement} */ (el.querySelector('.battle-ws-status'));
  const statusLabelEl = /** @type {HTMLElement} */ (el.querySelector('.battle-ws-label'));
  const muteBtn = /** @type {HTMLElement} */ (el.querySelector('.battle-mute-btn'));
  const muteIcon = /** @type {HTMLImageElement} */ (el.querySelector('.battle-mute-icon'));
  const weaponCardArt = /** @type {HTMLElement} */ (el.querySelector('.battle-weapon-card-art'));
  const weaponCardName = /** @type {HTMLElement} */ (el.querySelector('.battle-weapon-card-name'));
  const weaponCardStats = /** @type {HTMLElement} */ (el.querySelector('.battle-weapon-card-stats'));
  const ammoLoadedEl = /** @type {HTMLElement} */ (
    el.querySelector('.battle-ammo-loaded .battle-stat-value')
  );
  const ammoReserveEl = /** @type {HTMLElement} */ (
    el.querySelector('.battle-ammo-reserve .battle-stat-value')
  );
  const statDamageEl = /** @type {HTMLElement} */ (
    el.querySelector('.battle-weapon-card-stats [data-stat="damage"] .battle-stat-value')
  );
  const statRangeEl = /** @type {HTMLElement} */ (
    el.querySelector('.battle-weapon-card-stats [data-stat="range"] .battle-stat-value')
  );
  const statPenEl = /** @type {HTMLElement} */ (
    el.querySelector('.battle-weapon-card-stats [data-stat="penetration"] .battle-stat-value')
  );
  const weaponCardCondition = /** @type {HTMLElement} */ (
    el.querySelector('.battle-weapon-card-condition')
  );
  const weaponCardAp = /** @type {HTMLElement} */ (el.querySelector('.battle-weapon-card-ap'));
  const ammoSelect = /** @type {HTMLSelectElement} */ (el.querySelector('.battle-ammo-select'));
  const characterPortraitEl = /** @type {HTMLElement} */ (
    el.querySelector('.battle-character-portrait')
  );
  const characterNameEl = /** @type {HTMLElement} */ (el.querySelector('.battle-character-name'));
  const characterHpLabel = /** @type {HTMLElement} */ (
    el.querySelector('.battle-character-hp-label')
  );
  const characterHpFill = /** @type {HTMLElement} */ (
    el.querySelector('.battle-character-hp-fill')
  );
  const characterPsiLabel = /** @type {HTMLElement} */ (
    el.querySelector('.battle-character-psi-label')
  );
  const characterPsiFill = /** @type {HTMLElement} */ (
    el.querySelector('.battle-character-psi-fill')
  );
  const characterApLabel = /** @type {HTMLElement} */ (
    el.querySelector('.battle-character-ap-label')
  );
  const characterApFill = /** @type {HTMLElement} */ (
    el.querySelector('.battle-character-ap-fill')
  );
  const quickSlots = /** @type {HTMLButtonElement[]} */ ([
    ...el.querySelectorAll('.battle-quick-slot'),
  ]);

  /** Click suppression window after a drag-pan, in ms since load. */
  let suppressClickUntil = 0;

  /**
   * v0.59: E is next to the aim keys and used to end the turn instantly, so a
   * stray press (or a held key firing autorepeat) skipped the player's turn.
   * The first press arms a 2.5 s window; the second one ends the turn.
   */
  let endTurnArmedUntil = 0;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let endTurnHintTimer = null;

  // v0.71: animated gathering cursor state.
  /** @type {ReturnType<typeof setInterval> | null} */
  let gatherCursorTimer = null;
  let gatherCursorFrame = 0;
  /** @type {string | null} */
  let gatherCursorItem = null;

  /** Warm edge flash: reads as the moment damage lands, not as a light source. */
  function impactFlash() {
    if (!mapShell) return;
    mapShell.classList.remove('is-impact');
    void mapShell.offsetWidth;
    mapShell.classList.add('is-impact');
    setTimeout(() => mapShell.classList.remove('is-impact'), 320);
  }

  /** @type {BattleUi} */
  const ui = {
    state: null,
    mapView: null,
    initialCentered: false,
    mode: 'idle', // 'idle' | 'move' | 'shoot'
    selected: null,
    reachable: null,
    // v1.99: persistent reach shading for the local player's turn
    // (HoMM3-style dimmed field). Independent of ui.reachable so clearMode()
    // after a move does not blank the shading until the next sync.
    reach: null,
    reachPending: null,
    los: null,
    pendingTarget: null,
    // v0.53: body zone of the next shot, driven by the held aim key.
    aimZone: 'torso',
    throwItem: null,
    throwTarget: null,
    abilityId: null,
    abilityTarget: null,
    tactical: false,
    plan: [],
    busy: false,
    rewards: null,
    logView: { lastLength: 0, dirty: false, filter: 'all' },
    inventory: /** @type {any[]} */ ([]),
    ammoSignature: '',
    // v0.22: participant id → round in which its corpse was first rendered.
    // Dead enemies stay for one round, then leave the battlefield.
    deathRounds: new Map(),
  };
  /**
   * @type {Array<{ id: string, nameKey: string, type?: string,
   *   art?: { ground?: string, weather?: string } }>}
   */
  let worldLocations = [];
  /** @type {{ abilities: any[], available: boolean, cooldowns: Record<string, number> }} */
  let abilityData = { abilities: [], available: false, cooldowns: {} };
  /** @type {WebSocket | null} */
  let socket = null;
  /** @type {ReturnType<typeof setInterval> | null} */
  let keepalive = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let reconnectTimer = null;
  let reconnectAttempts = 0;
  /** @type {{ timer: ReturnType<typeof setTimeout>, resolve: (value: any) => void } | null} */
  let pendingAction = null;
  /** @type {{ destroy: () => void } | null} */
  let resultHandle = null;
  let resultShown = false;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let resultTimer = null;
  let planBusy = false;
  // v0.2-A4: weaponId → { burst, category }, used by the zone-preview hint and
  // to pick the shoot vs melee player animation.
  // v0.21: keyed by inventoryId because two copies of the same gun can have
  // different upgrades; the itemId map only serves old callers.
  /** @type {Map<number, WeaponInfo>} */
  const weaponBurst = new Map();
  /** @type {Map<string, WeaponInfo>} */
  const weaponBurstById = new Map();

  /**
   * @param {string} kind
   * @param {string} [key]
   */
  function setConnectionState(kind, key = `ui.battle.ws.${kind}`) {
    statusEl.className = `battle-ws-status ${kind}`;
    statusLabelEl.textContent = t(key);
  }

  function renderMute() {
    const muted = audio.isMuted();
    muteIcon.src = muted
      ? '/assets/icons/ui/sound_off.png'
      : '/assets/icons/ui/sound_on.png';
    const title = t(muted ? 'ui.battle.mute.off' : 'ui.battle.mute.on');
    muteBtn.title = title;
    muteBtn.setAttribute('aria-label', title);
  }

  // v0.96: PvP round timer (60 s per round). Solo/coop never show it.
  /** @type {string | null} */
  let pvpTimerDeadline = null;
  /** @type {string | null} */
  let pvpTimeoutRequested = null;
  /** @type {ReturnType<typeof setInterval> | null} */
  let pvpTimerInterval = null;

  /** @param {any} state */
  function isPvpState(state) {
    if (!state || !Array.isArray(state.participants)) return false;
    const players = /** @type {BattleParticipant[]} */ (
      state.participants.filter(
        (/** @type {BattleParticipant} */ participant) => participant.kind === 'player',
      )
    );
    const hasPlayerSide = players.some(
      (participant) => (participant.side ?? 'player') === 'player',
    );
    const hasEnemySide = players.some((participant) => participant.side === 'enemy');
    return hasPlayerSide && hasEnemySide;
  }

  /** @param {any} state */
  function syncPvpTimer(state) {
    const active =
      state &&
      state.status === 'active' &&
      isPvpState(state) &&
      typeof state.roundDeadlineAt === 'string';
    if (!active) {
      pvpTimerEl.hidden = true;
      pvpTimerDeadline = null;
      pvpTimeoutRequested = null;
      return;
    }
    pvpTimerEl.hidden = false;
    if (pvpTimerDeadline !== state.roundDeadlineAt) {
      pvpTimerDeadline = state.roundDeadlineAt;
      pvpTimeoutRequested = null;
    }
    renderPvpTimer();
  }

  function requestPvpTimeout() {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'timeout' }));
      return;
    }
    void postBattleTimeout(battleId, getLang())
      .then(({ status, data }) => {
        if (status === 200 && data?.state) handleStateMessage(data.state, true);
      })
      .catch(() => {});
  }

  function renderPvpTimer() {
    if (!pvpTimerDeadline) return;
    const deadline = Date.parse(pvpTimerDeadline);
    if (!Number.isFinite(deadline)) return;
    const left = Math.max(0, deadline - Date.now());
    const totalSeconds = Math.ceil(left / 1000);
    const mm = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
    const ss = String(totalSeconds % 60).padStart(2, '0');
    pvpTimerValueEl.textContent = `${mm}:${ss}`;
    pvpTimerEl.classList.toggle('is-low', left <= 10_000);
    if (left <= 0 && pvpTimeoutRequested !== pvpTimerDeadline) {
      pvpTimeoutRequested = pvpTimerDeadline;
      requestPvpTimeout();
    }
  }

  // Ends the transport without tearing down the map (the result overlay sits
  // on top of the last battle state).
  function stopSocket() {
    if (keepalive !== null) {
      clearInterval(keepalive);
      keepalive = null;
    }
    if (socket) {
      socket.onclose = null;
      socket.close(1000);
      socket = null;
    }
    setConnectionState('offline');
  }

  /** @param {any} result */
  function resolvePending(result) {
    if (!pendingAction) return;
    clearTimeout(pendingAction.timer);
    const pending = pendingAction;
    pendingAction = null;
    pending.resolve(result);
  }

  function disconnect() {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (resultTimer !== null) {
      clearTimeout(resultTimer);
      resultTimer = null;
    }
    stopSocket();
    if (pvpTimerInterval !== null) {
      clearInterval(pvpTimerInterval);
      pvpTimerInterval = null;
    }
    pvpTimerEl.hidden = true;
    document.removeEventListener('keydown', onBattleKeydown);
    document.removeEventListener('keyup', onBattleKeyup);
    window.removeEventListener('blur', onBattleBlur);
    resolvePending({ ok: false, error: 'offline' });
    resultHandle?.destroy();
    resultHandle = null;
    ui.mapView?.destroy();
    ui.mapView = null;
  }

  /**
   * @param {BattleStateData | null | undefined} state
   * @returns {BattleParticipant | null}
   */
  function playerOf(state) {
    if (!state) return null;
    const mine = options.characterId
      ? state.participants.find(
          (p) => p.kind === 'player' && p.refId === String(options.characterId),
        )
      : null;
    return mine ?? state.participants.find((p) => p.kind === 'player') ?? null;
  }

  /**
   * v1.31: host role can move to a joined ally when the original host leaves.
   * @param {BattleStateData | null | undefined} state
   * @returns {boolean}
   */
  function isLocalHost(state) {
    if (!state) return false;
    const hostId = state.context?.hostCharacterId;
    if (options.characterId !== undefined && hostId !== undefined) {
      return Number(hostId) === Number(options.characterId);
    }
    const mine = playerOf(state);
    return Boolean(mine && mine.id === 'player');
  }

  /**
   * v0.22: remember the round in which a corpse first appeared. Enemies are
   * hidden once the battle advances to a later round; the local player token
   * stays until the result overlay so a defeat still reads correctly.
   */
  /** @param {BattleStateData} state */
  function trackCorpses(state) {
    if (!state) return;
    for (const p of state.participants) {
      if (p.hp > 0) {
        ui.deathRounds.delete(p.id);
      } else if (!ui.deathRounds.has(p.id)) {
        ui.deathRounds.set(p.id, state.round ?? 0);
      }
    }
  }

  /**
   * @param {BattleStateData} state
   * @returns {BattleParticipant[]}
   */
  function renderableParticipants(state) {
    return state.participants.filter((p) => {
      if (p.hp > 0 || p.kind === 'player') return true;
      const diedRound = ui.deathRounds.get(p.id);
      return diedRound === undefined || (state.round ?? 0) <= diedRound;
    });
  }

  /** v0.21: the equipped instance, not the shared item id, owns the upgrades. */
  /**
   * @param {BattleParticipant | null} player
   * @returns {WeaponInfo | null}
   */
  function weaponInfoFor(player) {
    if (!player) return null;
    const inventoryId = player.equipment?.weaponInventoryId;
    if (inventoryId !== undefined && inventoryId !== null) {
      const info = weaponBurst.get(inventoryId);
      if (info) return info;
    }
    const itemId = player.equipment?.weaponId;
    return itemId ? weaponBurstById.get(itemId) ?? null : null;
  }

  /**
   * @param {BattleParticipant} participant
   * @returns {string}
   */
  function sideOfParticipant(participant) {
    return participant.side ?? (participant.kind === 'player' ? 'player' : 'enemy');
  }

  /** @param {string} participantId */
  function participantRow(participantId) {
    return /** @type {HTMLElement[]} */ ([
      ...el.querySelectorAll('[data-participant-id]'),
    ]).find((node) => node.dataset.participantId === participantId);
  }

  /** @param {string} participantId */
  function flashHeal(participantId) {
    const row = participantRow(participantId);
    restartClass(row ? row.querySelector('.battle-hp-bar') : null, 'hp-heal-flash');
  }

  /** @param {string} participantId */
  function flashPose(participantId) {
    const row = participantRow(participantId);
    restartClass(
      row ? row.querySelector('.battle-participant-pose') : null,
      'anim-stance-pulse',
    );
  }

  function clearMode() {
    ui.mode = 'idle';
    ui.reachable = null;
    ui.los = null;
    ui.pendingTarget = null;
    ui.throwItem = null;
    ui.throwTarget = null;
    ui.abilityId = null;
    ui.abilityTarget = null;
    ui.mapView?.setAreaPreview?.(null);
    zonesEl.hidden = true;
    itemsEl.hidden = true;
    syncAimCursor();
  }

  /**
   * v1.99: HoMM3-style reach shading. While it is the local player's turn the
   * client keeps the reachable set loaded (the server prices movement for the
   * remaining AP and the current stance), so the field stays dark outside the
   * player's reach at all times, not only in an explicit move mode.
   * @param {BattleStateData} state
   */
  async function syncReach(state) {
    if (!state || state.status !== 'active') {
      if (ui.reach) ui.mapView?.setReach?.(null);
      ui.reach = null;
      return;
    }
    const player = playerOf(state);
    if (!player || state.currentActorId !== player.id) {
      if (ui.reach) ui.mapView?.setReach?.(null);
      ui.reach = null;
      return;
    }
    const key = reachKey(player);
    if (ui.reach?.key === key) return;
    if (ui.reachPending === key) return;
    ui.reachPending = key;
    try {
      const { status, data } = await getBattleHighlight(battleId, 'move');
      // The state may have advanced while the request was in flight; a stale
      // answer is dropped and the next sync retries with the newer key.
      const current = ui.state;
      const currentKey =
        current && current.status === 'active'
          ? (() => {
              const p = playerOf(current);
              return p && current.currentActorId === p.id ? reachKey(p) : null;
            })()
          : null;
      if (currentKey !== key) return;
      ui.reach =
        status === 200 && data ? { key, set: new Set(data.reachable ?? []) } : null;
      // v1.99 fix: update the shading classes in place. A full redraw here
      // rebuilds the SVG mid-walk: mob move paths are consumed via moveSeq,
      // so the rebuild teleports walkers to their destination and snaps the
      // player's step tween. Class toggles never touch the tokens.
      const reachActor = playerOf(ui.state);
      ui.mapView?.setReach?.(
        ui.reach && reachActor
          ? {
              reach: ui.reach.set,
              actorKey: `${reachActor.hex.q},${reachActor.hex.r}`,
            }
          : null,
      );
    } catch {
      // No highlight endpoint (tests) — shading just stays off.
      ui.reach = null;
    } finally {
      if (ui.reachPending === key) ui.reachPending = null;
    }
  }

  /**
   * Cache key: actor + AP + stance + hex — any change needs a re-fetch.
   * @param {BattleParticipant} player
   */
  function reachKey(player) {
    return `${player.id}:${player.ap}:${player.position}:${player.hex.q},${player.hex.r}`;
  }

  // v0.53: hold a key to aim at a body zone. The cursor follows the held zone,
  // so the player reads the shot before clicking; releasing returns to the
  // torso. A and D both mean "arms" (mirrored hands on the keyboard row).
  const AIM_KEYS = /** @type {Record<string, 'head'|'arms'|'legs'>} */ ({
    KeyW: 'head',
    KeyA: 'arms',
    KeyD: 'arms',
    KeyX: 'legs',
  });
  /** Held aim zones, newest last. @type {Array<'head'|'torso'|'arms'|'legs'>} */
  const heldAimZones = [];

  /** @param {'head'|'torso'|'arms'|'legs'} zone */
  function setAimZone(zone) {
    if (ui.aimZone === zone) return;
    ui.aimZone = zone;
    syncAimCursor();
  }

  /** Stops the animated gather cursor and restores the default pointer. */
  function clearGatherCursor() {
    if (gatherCursorTimer) {
      clearInterval(gatherCursorTimer);
      gatherCursorTimer = null;
    }
    gatherCursorItem = null;
    if (mapShell) {
      delete mapShell.dataset.gatherCursor;
      mapShell.style.removeProperty('--gather-cursor');
    }
  }

  /**
   * Applies the dynamic gathering cursor for the hovered resource.
   * @param {string | null | undefined} itemId
   * @param {'far' | 'blocked' | 'ready' | null} cursorState
   */
  function setGatherCursor(itemId, cursorState) {
    if (!mapShell) return;
    if (!cursorState) {
      clearGatherCursor();
      return;
    }
    if (gatherCursorTimer) {
      clearInterval(gatherCursorTimer);
      gatherCursorTimer = null;
    }
    gatherCursorItem = itemId ?? null;
    // Far/blocked are static; ready cycles four glow frames in real time so the
    // cursor visibly changes while the player is in range.
    gatherCursorFrame = 0;
    mapShell.dataset.gatherCursor = cursorState;
    mapShell.style.setProperty(
      '--gather-cursor',
      gatherCursorCss(itemId, cursorState, 0),
    );
    if (cursorState === 'ready') {
      gatherCursorTimer = setInterval(() => {
        if (!mapShell?.isConnected || mapShell.dataset.gatherCursor !== 'ready') {
          if (gatherCursorTimer) clearInterval(gatherCursorTimer);
          gatherCursorTimer = null;
          return;
        }
        gatherCursorFrame = (gatherCursorFrame + 1) % 4;
        mapShell.style.setProperty(
          '--gather-cursor',
          gatherCursorCss(gatherCursorItem, 'ready', gatherCursorFrame),
        );
      }, GATHER_CURSOR_FRAME_MS);
    }
  }

  /** Cursor + zone-button state follow the mode and the held key. */
  function syncAimCursor() {
    const aiming = ui.mode === 'shoot';
    mapShell.dataset.mode = ui.mode;
    if (ui.mode !== 'idle') clearGatherCursor();
    if (aiming) {
      mapShell.dataset.aim = ui.aimZone;
    } else {
      delete mapShell.dataset.aim;
    }
    for (const btn of zonesEl.querySelectorAll('[data-zone]')) {
      const zone = /** @type {HTMLElement} */ (btn).dataset.zone;
      btn.classList.toggle('active', aiming && zone === ui.aimZone);
    }
  }

  /** v1.13: anchors the four-zone picker next to the pending target token. */
  function positionZonePicker() {
    if (zonesEl.hidden || !mapShell || !ui.state) return;
    const target = ui.pendingTarget
      ? ui.state.participants.find((p) => p.id === ui.pendingTarget && p.hp > 0)
      : null;
    if (!target) return;
    const point = ui.mapView?.clientPoint?.(target.hex);
    const shellRect = mapShell.getBoundingClientRect();
    const pickerWidth = zonesEl.offsetWidth || 52;
    const pickerHeight = zonesEl.offsetHeight || 214;
    const margin = 8;
    if (!point || shellRect.width <= 0 || shellRect.height <= 0) {
      zonesEl.style.left = `${Math.max(margin, Math.round((shellRect.width - pickerWidth) / 2))}px`;
      zonesEl.style.top = `${margin}px`;
      return;
    }
    const targetX = point.x - shellRect.left;
    const targetY = point.y - shellRect.top;
    // Prefer the right side of the token; flip left when the viewport edge is close.
    let left = targetX + point.size * 0.72 + 6;
    if (left + pickerWidth > shellRect.width - margin) {
      left = targetX - point.size * 0.72 - pickerWidth - 6;
    }
    left = Math.min(
      Math.max(margin, left),
      Math.max(margin, shellRect.width - pickerWidth - margin),
    );
    let top = targetY - pickerHeight / 2;
    top = Math.min(
      Math.max(margin, top),
      Math.max(margin, shellRect.height - pickerHeight - margin),
    );
    zonesEl.style.left = `${Math.round(left)}px`;
    zonesEl.style.top = `${Math.round(top)}px`;
  }

  /** @param {string} error */
  function showError(error) {
    const key = `battle.error.${error || 'invalid_action'}`;
    errorEl.textContent = t(key);
    errorEl.hidden = false;
  }

  function clearError() {
    errorEl.hidden = true;
    errorEl.textContent = '';
  }

  /**
   * @param {BattleStateData} state
   * @param {BattleParticipant | null} player
   */
  function renderSidePanels(state, player) {
    const info = weaponInfoFor(player);
    const item = info?.item;
    /** Hide a stat cell (and its icon) when there is no value to show. */
    const showIf = (/** @type {HTMLElement} */ valueEl) => {
      const stat = valueEl.closest('.battle-stat');
      if (stat) stat.toggleAttribute('hidden', valueEl.textContent === '');
    };
    weaponCardArt.replaceChildren(
      item ? itemIcon(item, '—', 'battle-weapon-card-icon') : document.createTextNode('—'),
    );
    weaponCardName.textContent = item
      ? t(item.nameKey)
      : t('ui.battle.weapon_card.none');
    if (player && item) {
      const loaded = player.weaponCharges ?? item.charges ?? 0;
      // `item` is the effective instance from GET /api/inventory: the server
      // already adds the magazine upgrade to `charges` (effectiveWeapon). The
      // base definition plus the upgrade level is the capacity, so adding
      // weaponCondition.magazine to the effective charges counted it twice
      // (M1911A1: 7 + 3 upgrade showed "10 / 13" instead of "10 / 10").
      const capacity = info.baseItem
        ? (info.baseItem.charges ?? 0) + (player.weaponCondition?.magazine ?? 0)
        : (item.charges ?? 0);
      ammoLoadedEl.textContent = `${loaded} / ${capacity}`;
      ammoReserveEl.textContent =
        player.ammoReserve !== undefined
          ? t('ui.battle.weapon_card.reserve', { n: player.ammoReserve })
          : '';
      statDamageEl.textContent = `${item.damage?.min ?? 0}–${item.damage?.max ?? 0}`;
      statRangeEl.textContent = String(item.range ?? 0);
      statPenEl.textContent = String(item.pen ?? item.penetration ?? 0);
      showIf(ammoLoadedEl);
      showIf(ammoReserveEl);
      showIf(statDamageEl);
      showIf(statRangeEl);
      showIf(statPenEl);
      weaponCardStats.classList.toggle('stat-buffed', statBuffed(item, info.baseItem));
      weaponCardStats.classList.toggle('stat-debuffed', statDebuffed(item, info.baseItem));
      weaponCardCondition.textContent = player.weaponCondition
        ? t('ui.battle.weapon_condition', {
            pct: Math.round(
              (player.weaponCondition.current /
                Math.max(1, player.weaponCondition.base)) *
                100,
            ),
          })
        : '';
      weaponCardAp.textContent = t(
        info.category === 'melee'
          ? 'ui.battle.weapon_card.melee'
          : 'ui.battle.weapon_card.ap',
        { ap: shootApOf(state, info.category) },
      );
    } else {
      ammoLoadedEl.textContent = '';
      ammoReserveEl.textContent = '';
      statDamageEl.textContent = '';
      statRangeEl.textContent = '';
      statPenEl.textContent = '';
      showIf(ammoLoadedEl);
      showIf(ammoReserveEl);
      showIf(statDamageEl);
      showIf(statRangeEl);
      showIf(statPenEl);
      weaponCardStats.classList.remove('stat-buffed', 'stat-debuffed');
      weaponCardCondition.textContent = '';
      weaponCardAp.textContent = '';
    }

    const choices = (player?.ammoChoices ?? []).filter(
      (choice) => choice.rounds > 0 || choice.itemId === player?.ammoChoiceId,
    );
    const signature = `${player?.ammoChoiceId ?? ''}|${choices
      .map((choice) => `${choice.itemId}:${choice.rounds}`)
      .join(',')}`;
    if (signature !== ui.ammoSignature) {
      ui.ammoSignature = signature;
      ammoSelect.replaceChildren();
      if (choices.length === 0) {
        const option = document.createElement('option');
        option.value = '';
        option.textContent = t('ui.battle.weapon_card.no_ammo');
        ammoSelect.append(option);
      } else {
        for (const choice of choices) {
          const option = document.createElement('option');
          option.value = choice.itemId;
          const bonus = (choice.damageBonus ?? 0) + (choice.penBonus ?? 0);
          option.textContent = `${t(choice.nameKey)} (${choice.rounds})${
            bonus > 0 ? ` +${bonus}` : ''
          }`;
          option.selected = choice.itemId === player?.ammoChoiceId;
          ammoSelect.append(option);
        }
      }
      ammoSelect.disabled = choices.length < 2;
    }

    if (!characterPortraitEl.childElementCount) {
      characterPortraitEl.append(
        characterPortrait(
          options.character ?? {
            gender: player?.gender,
          },
          'battle-character-portrait-img',
        ),
      );
    }
    const character = options.character;
    characterNameEl.textContent = `${character?.name ?? player?.characterName ?? ''}${
      player?.level ? ` · ${player.level}` : ''
    }`;
    if (player) {
      characterHpLabel.textContent = t('ui.battle.hud.hp', {
        cur: player.hp ?? 0,
        max: player.hpMax ?? 0,
      });
      characterHpFill.style.width = `${Math.max(
        0,
        Math.min(100, ((player.hp ?? 0) / Math.max(1, player.hpMax ?? 1)) * 100),
      )}%`;
      characterPsiLabel.textContent = t('ui.battle.psi', {
        cur: player.psi ?? 0,
        max: player.psiMax ?? 0,
      });
      characterPsiFill.style.width = `${Math.max(
        0,
        Math.min(100, ((player.psi ?? 0) / Math.max(1, player.psiMax ?? 1)) * 100),
      )}%`;
      characterApLabel.textContent = t('ui.battle.ap', {
        cur: player.ap ?? 0,
        max: player.apMax ?? 0,
      });
      characterApFill.style.width = `${Math.max(
        0,
        Math.min(100, ((player.ap ?? 0) / Math.max(1, player.apMax ?? 1)) * 100),
      )}%`;
    }
  }

  /**
   * @param {BattleStateData} state
   * @param {BattleParticipant | null} player
   */
  function renderQuickbar(state, player) {
    const active =
      state.status === 'active' &&
      player !== null &&
      state.currentActorId === player.id;
    const weaponInfo = weaponInfoFor(player);
    const medkit = ui.inventory.find(
      (row) =>
        row.item?.type === 'consumable' && (row.item.effect?.heal ?? 0) > 0,
    );
    // v1.96.2: the food slot — cooked dishes only (foodBuff consumables).
    const food = ui.inventory.find(
      (row) =>
        row.item?.type === 'consumable' &&
        row.item.effect?.foodBuff !== undefined,
    );
    const abilities = abilityData.available ? abilityData.abilities.slice(0, 3) : [];
    const slots = [
      {
        icon: weaponInfo?.item
          ? itemIcon(weaponInfo.item, '—', 'battle-quick-icon-img')
          : document.createTextNode('—'),
        name: weaponInfo ? t(weaponInfo.nameKey) : t('ui.battle.quickbar.empty'),
        meta:
          weaponInfo && player
            ? t('ui.battle.quickbar.ap', { ap: shootApOf(state, weaponInfo.category) })
            : '',
        enabled: active && Boolean(weaponInfo),
        action: () => void openWeapons(),
      },
      {
        icon: medkit
          ? itemIcon(medkit.item, '+', 'battle-quick-icon-img')
          : document.createTextNode('+'),
        name: medkit
          ? `${t(medkit.item.nameKey)} ×${medkit.qty}`
          : t('ui.battle.quickbar.empty'),
        meta: medkit
          ? t('ui.battle.quickbar.ap', { ap: apCostOf(state, 'useItem', 8) })
          : '',
        enabled: active && Boolean(medkit) && (player?.ap ?? 0) >= apCostOf(state, 'useItem', 8),
        action: () => {
          if (medkit) {
            void doAction({
              type: 'useItem',
              itemId: medkit.itemId,
              inventoryId: medkit.inventoryId,
            });
          } else {
            void openItems();
          }
        },
      },
      {
        // v1.96.2: eat-from-inventory quick slot (cooked dishes).
        icon: food
          ? itemIcon(food.item, '🍜', 'battle-quick-icon-img')
          : document.createTextNode('🍜'),
        name: food
          ? `${t(food.item.nameKey)} ×${food.qty}`
          : t('ui.battle.quickbar.no_food'),
        meta: food
          ? t('ui.battle.quickbar.ap', { ap: apCostOf(state, 'useItem', 8) })
          : '',
        enabled: active && Boolean(food) && (player?.ap ?? 0) >= apCostOf(state, 'useItem', 8),
        action: () => {
          if (food) {
            void doAction({
              type: 'useItem',
              itemId: food.itemId,
              inventoryId: food.inventoryId,
            });
          } else {
            void openItems();
          }
        },
      },
      ...[0, 1, 2].map((slotIndex) => {
        const ability = abilities[slotIndex];
        if (!ability) return null;
        const cooldown = player?.abilityCooldowns?.[ability.id] ?? 0;
        let icon;
        if (ability.iconImage) {
          icon = document.createElement('img');
          icon.className = 'battle-quick-icon-img battle-ability-icon';
          icon.src = ability.iconImage;
          icon.alt = '';
        } else {
          icon = document.createTextNode(ability.icon || '✦');
        }
        return {
          icon,
          name: t(ability.nameKey),
          meta:
            cooldown > 0
              ? t('ui.battle.abilities.cooldown', { n: cooldown })
              : t('ui.battle.quickbar.ap', { ap: ability.costAp }),
          enabled:
            active &&
            cooldown === 0 &&
            (player?.ap ?? 0) >= ability.costAp &&
            (player?.psi ?? 0) >= ability.costPsi,
          action: () => activateAbility(ability),
        };
      }),
      {
        icon: (() => {
          const img = document.createElement('img');
          img.className = 'battle-quick-icon-img';
          img.src = '/assets/icons/ui/battle_endturn.png';
          img.alt = '';
          return img;
        })(),
        name: t('ui.battle.button.end_turn'),
        meta: '',
        enabled: active,
        action: () => {
          void doAction({ type: 'endTurn' });
        },
      },
    ];
    quickSlots.forEach((button, index) => {
      const slot = slots[index];
      const iconEl = button.querySelector('.battle-quick-icon');
      const nameEl = button.querySelector('.battle-quick-name');
      const metaEl = button.querySelector('.battle-quick-meta');
      if (!slot) {
        iconEl?.replaceChildren(document.createTextNode('·'));
        if (nameEl) nameEl.textContent = '';
        if (metaEl) metaEl.textContent = '';
        button.disabled = true;
        button.removeAttribute('title');
        return;
      }
      iconEl?.replaceChildren(slot.icon);
      if (nameEl) nameEl.textContent = slot.name;
      if (metaEl) metaEl.textContent = slot.meta;
      button.disabled = !slot.enabled;
      button.title = `${index + 1}: ${slot.name}`;
      button.onclick = slot.enabled ? slot.action : null;
    });
  }

  /** @param {number} index */
  function activateQuickSlot(index) {
    const player = playerOf(ui.state);
    if (!player || ui.state?.currentActorId !== player.id) return;
    const button = quickSlots[index - 1];
    if (button?.disabled) return;
    if (index === 1) {
      void openWeapons();
      return;
    }
    if (index === 2) {
      const medkit = ui.inventory.find(
        (row) =>
          row.item?.type === 'consumable' && (row.item.effect?.heal ?? 0) > 0,
      );
      if (medkit) {
        void doAction({
          type: 'useItem',
          itemId: medkit.itemId,
          inventoryId: medkit.inventoryId,
        });
      } else {
        void openItems();
      }
      return;
    }
    if (index === 3) {
      const food = ui.inventory.find(
        (row) =>
          row.item?.type === 'consumable' &&
          row.item.effect?.foodBuff !== undefined,
      );
      if (food) {
        void doAction({
          type: 'useItem',
          itemId: food.itemId,
          inventoryId: food.inventoryId,
        });
      } else {
        void openItems();
      }
      return;
    }
    if (index === 7) {
      void doAction({ type: 'endTurn' });
      return;
    }
    const ability = abilityData.abilities[index - 4];
    if (ability) activateAbility(ability);
  }

  function redraw() {
    const state = ui.state;
    if (!state) return;
    clearGatherCursor();
    const player = playerOf(state);
    const active =
      state.status === 'active' &&
      player !== null &&
      state.currentActorId === player.id;
    syncAimCursor();
    mapWrap.classList.toggle(
      'is-pannable',
      mapWrap.scrollWidth > mapWrap.clientWidth + 1 ||
        mapWrap.scrollHeight > mapWrap.clientHeight + 1,
    );

    roundEl.textContent = t('ui.battle.round', { n: state.round });
    if (waveEl) {
      const wave = state.context?.missionWave ?? 0;
      const waveTotal = state.context?.missionWaveTotal ?? 1;
      waveEl.textContent = waveTotal > 1
        ? t('ui.battle.wave', { current: wave + 1, total: waveTotal })
        : '';
      waveEl.hidden = waveTotal <= 1;
    }
    if (state.status === 'active') {
      const actor = state.participants.find((p) => p.id === state.currentActorId);
      if (actor?.id === player?.id) {
        turnEl.textContent = t('ui.battle.turn.player', { round: state.round });
      } else if (actor?.kind === 'player') {
        turnEl.textContent = t('ui.battle.turn.player_other', {
          name: participantName(actor),
        });
      } else {
        turnEl.textContent = t('ui.battle.turn.mob', {
          mob: actor ? participantName(actor) : '',
        });
      }
    } else {
      turnEl.textContent = '';
    }
    const bannerKey =
      state.status === 'victory'
        ? 'battle.log.victory'
        : state.status === 'defeat'
          ? 'battle.log.defeat'
          : state.status === 'fled'
            ? 'battle.log.escape_success'
            : null;
    if (bannerKey) {
      bannerEl.hidden = false;
      bannerEl.textContent = t(bannerKey);
    } else if (state.context?.gmEvent) {
      // v0.6-LAN: the AI game master can direct the active shared battle.
      bannerEl.hidden = false;
      bannerEl.textContent = `${t(state.context.gmEvent.nameKey)} — ${t(
        state.context.gmEvent.descriptionKey,
      )}`;
    } else {
      bannerEl.hidden = true;
    }

    if (player) {
      stanceEl.textContent = t('ui.battle.position_label', {
        stance: t(`ui.battle.position.${player.position}`),
      });
    }

    hintEl.textContent =
      ui.mode === 'move'
        ? t('ui.battle.mode.move')
        : ui.mode === 'shoot'
          ? t('ui.battle.mode.shoot')
          : ui.mode === 'ground'
            ? t('ui.battle.mode.ground')
            : ui.mode === 'throw'
            ? t('ui.battle.mode.throw')
            : ui.mode === 'flare'
              ? t('ui.battle.mode.flare')
              : ui.mode === 'ability'
                ? t('ui.battle.mode.ability')
                : state.context?.missionStealth
                  ? t('ui.battle.stealth.hint')
                  : state.status === 'active' && player && player.hex?.q === 0
                    ? t('ui.battle.escape.hint', {
                        progress: String(player.escapeProgress ?? 0),
                      })
                    : '';

    const pendingTarget =
      ui.pendingTarget && state.participants.find((p) => p.id === ui.pendingTarget && p.hp > 0);
    if (anglePreviewEl) {
      if (player && pendingTarget) {
        const angle = getArmorAngle({
          attackerHex: player.hex,
          targetHex: pendingTarget.hex,
          targetFacing: pendingTarget.facing,
        });
        anglePreviewEl.textContent = t('ui.battle.angle.preview', {
          angle: t(`ui.battle.angle.${angle}`),
          mult: ARMOR_ANGLE_MULT[angle].toFixed(1),
        });
        anglePreviewEl.dataset.angle = angle;
      } else {
        anglePreviewEl.textContent = '';
        anglePreviewEl.removeAttribute('data-angle');
      }
    }
    if (dodgePreviewEl) {
      const backHit = player && pendingTarget && anglePreviewEl?.dataset.angle === 'back';
      dodgePreviewEl.hidden = !backHit;
      dodgePreviewEl.textContent = backHit ? t('ui.battle.angle.dodge_disabled') : '';
    }
    if (burstPreviewEl) {
      const burst = player ? (weaponInfoFor(player)?.burst ?? 1) : 1;
      const showBurst = Boolean(pendingTarget) && burst > 1;
      burstPreviewEl.hidden = !showBurst;
      burstPreviewEl.textContent = showBurst ? t('ui.battle.burst.preview', { burst }) : '';
    }

    // Button availability (server still validates everything).
    renderPlan();
    const hasWeapon = Boolean(player && player.equipment.weaponId !== null);
    const hasMagazine = hasWeapon && player?.weaponCharges !== undefined;
    const playerAp = player?.ap ?? 0;
    const weaponInfo = weaponInfoFor(player);
    /** @type {Record<string, boolean>} */
    const availability = {
      move: active && playerAp > 0,
      shoot:
        active &&
        hasWeapon &&
        weaponInfo?.category !== 'flare' &&
        (!hasMagazine || (player?.weaponCharges ?? 0) > 0) &&
        playerAp >= (weaponInfo ? shootApOf(state, weaponInfo.category) : 8),
      // Throw AP is item-specific (throwable.apCost), so the toolbar only
      // checks that any AP remains; the server validates the exact cost.
      throw: active && playerAp > 0,
      ground:
        active &&
        hasWeapon &&
        weaponInfo?.category !== 'flare' &&
        (!hasMagazine || (player?.weaponCharges ?? 0) > 0) &&
        playerAp >= (weaponInfo ? shootApOf(state, weaponInfo.category) : 8),
      flare:
        active &&
        hasWeapon &&
        weaponInfo?.category === 'flare' &&
        (!hasMagazine || (player?.weaponCharges ?? 0) > 0) &&
        playerAp >= apCostOf(state, 'shootFlare', 6),
      aim: active && playerAp >= apCostOf(state, 'aim', 5),
      stance: active,
      stance_stand: active,
      stance_crouch: active,
      stance_run: active,
      stance_cover: active,
      reload:
        active &&
        hasMagazine &&
        (player.ammoReserve === undefined || player.ammoReserve > 0),
      item: active && playerAp >= apCostOf(state, 'useItem', 8),
      weapon: active && playerAp >= apCostOf(state, 'switchWeapon', 4),
      ability:
        active &&
        abilityData.available &&
        abilityData.abilities.some(
          (ability) =>
            playerAp >= ability.costAp &&
            (player?.psi ?? 0) >= ability.costPsi &&
            (player?.abilityCooldowns?.[ability.id] ?? 0) === 0,
        ),
      tactical: active,
      end_turn: active,
    };
    const playerArmBroken =
      player?.effects?.some((effect) => effect.id === 'arm_broken') ?? false;
    const abilityCost = abilityData.abilities.length > 0
      ? Math.min(...abilityData.abilities.map((ability) => ability.costAp))
      : 0;
    /** @param {string} action */
    const costFor = (action) => {
      switch (action) {
        case 'shoot':
        case 'ground':
          return weaponInfo ? shootApOf(state, weaponInfo.category) : 8;
        case 'flare':
          return apCostOf(state, 'shootFlare', 6);
        case 'aim':
          return apCostOf(state, 'aim', 5);
        case 'item':
          return apCostOf(state, 'useItem', 8);
        case 'weapon':
          return apCostOf(state, 'switchWeapon', 4);
        case 'reload': {
          const category = weaponInfo?.category;
          if (!category || category === 'melee') return 0;
          return apCostOf(
            state,
            `reload${category.charAt(0).toUpperCase()}${category.slice(1)}`,
            5,
          );
        }
        case 'stance_stand':
        case 'stance_crouch':
          return apCostOf(state, 'setStanceStandCrouch', 3);
        case 'stance_run':
          return apCostOf(state, 'setStanceRunEnter', 3);
        case 'stance_cover':
          return apCostOf(state, 'setStanceCover', 5);
        case 'stance':
          return apCostOf(state, 'setStanceStandCrouch', 3);
        case 'ability':
          return abilityCost;
        default:
          return 0;
      }
    };
    for (const btn of /** @type {NodeListOf<HTMLButtonElement>} */ (
      el.querySelectorAll('.battle-btn, .battle-card-tool')
    )) {
      const action = btn.dataset.action;
      btn.disabled = !availability[action ?? ''];
      btn.classList.toggle('active', action === 'tactical' ? ui.tactical : action === ui.mode);
      const cost = costFor(action ?? '');
      const badge = btn.querySelector('.battle-btn-cost');
      if (badge) badge.textContent = cost > 0 ? `[${cost}]` : '';
      if (action?.startsWith('stance_')) {
        // v0.65: keep the stance effect hint on enabled buttons; the updater
        // used to strip every title right after the initial render.
        btn.title = t(`ui.battle.stance_hint.${action.slice(7)}`);
      } else if (action === 'tactical') {
        btn.title = t(
          ui.tactical ? 'ui.battle.button.tactical_off' : 'ui.battle.button.tactical',
        );
        btn.setAttribute('aria-pressed', String(ui.tactical));
      } else if (action === 'shoot' && playerArmBroken) {
        btn.title = t('battle.error.arm_broken');
      } else if (action === 'flare') {
        btn.title = t('ui.battle.button.flare_hint');
      } else if (btn.disabled) {
        btn.title = t('ui.battle.button.disabled');
      } else {
        btn.removeAttribute('title');
      }
    }
    // Stance buttons show which posture is current.
    for (const key of ['stand', 'crouch', 'run', 'cover']) {
      const btn = /** @type {HTMLButtonElement | null} */ (
        buttonsEl.querySelector(`[data-action="stance_${key}"]`)
      );
      btn?.classList.toggle('active', player?.position === key);
    }

    const highlight = {
      selected: ui.selected,
      reachable: ui.reachable ?? ui.reach?.set ?? undefined,
      los: ui.los ?? undefined,
    };
    const location = worldLocations.find(
      (entry) => entry.id === state.context?.locationId,
    );
    // v0.56 L0: the overlay palette follows the same terrain kind the hex
    // renderer uses, so the grade never disagrees with the ground colours.
    const paletteKind = terrainPalette(location ?? null).kind;
    mapShell.dataset.biome = paletteKind;
    mapShell.dataset.atmo = atmosphereFor(paletteKind, location?.art?.weather);
    const backgroundUrl = battleBackgroundUrl(
      state.context?.locationId,
      state.context?.dungeonId,
    ) ?? undefined;
    const participantsToRender = renderableParticipants(state);
    const localPlayerId = player?.id ?? null;
    if (ui.mapView) {
      ui.mapView.update({
        map: state.map,
        participants: participantsToRender,
        areas: state.areas ?? [],
        crates: state.crates ?? [],
        forageables: state.forageables ?? [],
        highlight,
        currentActorId: state.currentActorId,
        location,
        backgroundUrl,
        context: state.context,
        seed: state.id,
        localPlayerId,
      });
    } else {
      ui.mapView = hexRender(mapWrap, {
        map: state.map,
        participants: participantsToRender,
        areas: state.areas ?? [],
        crates: state.crates ?? [],
        forageables: state.forageables ?? [],
        highlight,
        currentActorId: state.currentActorId,
        location,
        backgroundUrl,
        context: state.context,
        seed: state.id,
        localPlayerId,
        onHexClick: handleHexClick,
        /** @param {BattleHex | null} hex */
        onHexHover: (hex) => {
          if (!hex) {
            // Leaving the field / crossing between hexes must not rebuild the
            // whole battle screen: that reflowed the scaled map and made the
            // viewport jump under the cursor.
            clearGatherCursor();
            hintEl.textContent = '';
            return;
          }
          const player = ui.state ? playerOf(ui.state) : null;
          if (!player) return;
          // v0.71: hovering a gatherable patch/crate swaps the cursor art:
          // far (walk), blocked (no AP) or an animated ready-to-gather loop.
          if (ui.mode === 'idle') {
            const patch = findForageAt(hex);
            const crate = patch ? null : findCrateAt(hex);
            const target = patch ?? crate;
            if (target) {
              const itemId = patch ? patch.itemId : 'crate';
              const costKey = patch ? 'gather' : 'openCrate';
              const cost = apCostOf(ui.state ?? state, costKey, 2);
              const cursorState = gatherCursorState({
                hovered: true,
                ready: true,
                mode: ui.mode,
                distance: hexDistance(player.hex, hex),
                ap: player.ap ?? 0,
                cost,
              });
              setGatherCursor(itemId, cursorState);
              hintEl.textContent = t(
                cursorState === 'ready'
                  ? 'ui.battle.forage.hint_ready'
                  : cursorState === 'blocked'
                    ? 'ui.battle.forage.hint_no_ap'
                    : 'ui.battle.forage.hint_far',
              );
              return;
            }
          }
          clearGatherCursor();
          // v1.94: hovering the escape zone explains the exit before the
          // player commits a move into the leftmost column.
          if (ui.mode === 'idle' && hex.q === 0) {
            hintEl.textContent = t('ui.battle.escape.hover_hint');
            return;
          }
          if (ui.mode === 'move' && ui.reachable) {
            const path = buildPath(player.hex, hex, ui.reachable);
            if (path && path.length > 0) {
              const position = player.position ?? 'stand';
              const key = position === 'run'
                ? 'moveRun'
                : position === 'crouch'
                  ? 'moveCrouch'
                  : 'moveStand';
              const stepCost = apCostOf(ui.state ?? state, key, 4);
              hintEl.textContent = t('ui.battle.move_cost', {
                steps: path.length,
                ap: path.length * stepCost,
              });
              return;
            }
          } else if (ui.mode === 'idle') {
            const steps = hexDistance(player.hex, hex);
            if (steps > 0) {
              const position = player.position ?? 'stand';
              const key = position === 'run'
                ? 'moveRun'
                : position === 'crouch'
                  ? 'moveCrouch'
                  : 'moveStand';
              const stepCost = apCostOf(ui.state ?? state, key, 4);
              hintEl.textContent = t('ui.battle.move_cost', {
                steps,
                ap: steps * stepCost,
              });
              return;
            }
          }
          if (ui.mode === 'shoot' || ui.mode === 'ground' || ui.mode === 'flare') {
            hintEl.textContent = t('ui.battle.range_hint', {
              n: hexDistance(player.hex, hex),
            });
          }
        },
      });
    }
    if (!ui.initialCentered && ui.mapView && player) {
      ui.mapView.centerOn?.(player.hex);
      ui.initialCentered = true;
    }
    renderSidePanels(state, player);
    renderQuickbar(state, player);
    const turnOrder = new Map((state.turnOrder ?? []).map((id, index) => [id, index]));
    const orderedParticipants = [...participantsToRender].sort(
      (a, b) => (turnOrder.get(a.id) ?? 99) - (turnOrder.get(b.id) ?? 99),
    );
    /** @param {BattleParticipant} p */
    const teamOf = (p) => (sideOfParticipant(p) === 'player' ? 'player' : 'enemy');
    renderParticipants(
      participantsEls.player,
      orderedParticipants.filter((p) => teamOf(p) === 'player'),
      state.currentActorId,
    );
    renderParticipants(
      participantsEls.enemy,
      orderedParticipants.filter((p) => teamOf(p) === 'enemy'),
      state.currentActorId,
    );
    renderLog(logEl, logButton, state.log, state.participants, ui.logView);
    const current = state.participants.find((p) => p.id === state.currentActorId);
    const mine = playerOf(state);
    skipBtn.hidden = !(
      state.status === 'active' &&
      isLocalHost(state) &&
      current?.kind === 'player' &&
      current.id !== mine?.id &&
      Boolean(current.disconnectedAt)
    );
    positionZonePicker();
    // v1.97.6: the state on screen now matches this fingerprint.
    lastDrawnFingerprint = stateFingerprint(state);
  }

  /** @param {BattleStateData} state */
  // v1.97.6: fingerprint of everything a redraw renders from the state. Two
  // states with equal fingerprints produce identical maps, so the second
  // applyState (WS echo of an action the HTTP response already drew) skips
  // the full SVG rebuild — on the v1.97 full-bleed board that rebuild is a
  // ~80 ms main-thread task and a full repaint of a 3800x1100 px canvas.
  /** @param {BattleStateData} state */
  function stateFingerprint(state) {
    const parts = [
      state.status,
      state.round,
      state.currentActorId ?? '',
      state.log.length,
      state.log.at(-1)?.createdAt ?? '',
      state.map.obstacles.length,
    ];
    for (const p of state.participants) {
      parts.push(
        p.id,
        p.hex.q,
        p.hex.r,
        p.ap ?? 0,
        p.hp,
        p.hpMax,
        p.position ?? '',
        p.moveSeq ?? 0,
        p.escapeProgress ?? -1,
      );
    }
    return parts.join('|');
  }

  let lastDrawnFingerprint = '';

  // v1.97.6: a direct redraw only when the drawn state actually differs —
  // mode/highlight changes redraw unconditionally, state echoes are skipped.
  function redrawIfChanged() {
    if (!ui.state || stateFingerprint(ui.state) !== lastDrawnFingerprint) redraw();
  }

  /** @param {BattleStateData} state */
  function applyState(state) {
    const previousStatus = ui.state?.status;
    const previousWidth = ui.state?.map.width ?? 0;
    const sameAsDrawn = stateFingerprint(state) === lastDrawnFingerprint;
    trackCorpses(state);
    ui.state = state;
    if (!sameAsDrawn) {
      syncPvpTimer(state);
      if (ui.pendingTarget) {
        const target = state.participants.find(
          (p) => p.id === ui.pendingTarget && p.hp > 0,
        );
        // A dead target ends the attack mode completely; leaving ui.mode in
        // 'shoot' with a hidden zone picker blocked idle movement.
        if (!target) clearMode();
      }
      redraw();
    }
    // v1.99: keep the HoMM3 reach shading in sync with AP/stance/hex changes.
    void syncReach(state);
    if (state.map.width > previousWidth) {
      const waveMob = [...state.participants]
        .reverse()
        .find((participant) => participant.kind === 'mob' && participant.hp > 0);
      if (waveMob) ui.mapView?.centerOn?.(waveMob.hex, 'smooth');
    }
    if (state.status !== 'active' && previousStatus === 'active') clearMode();
  }

  /**
   * @param {BattleParticipant} target
   * @returns {{ clip: string, facing: number } | undefined}
   */
  function attackClip(target) {
    const player = playerOf(ui.state);
    if (!player) return undefined;
    const info = weaponInfoFor(player);
    const melee = info?.category === 'melee';
    const clip = melee ? 'melee' : player.position === 'crouch' ? 'shootCrouch' : 'shoot';
    const from = hexToPixel(player.hex, 1);
    const to = hexToPixel(target.hex, 1);
    const facing = to.x < from.x ? -1 : 1;
    ui.mapView?.playPlayerClip(clip, facing);
  }

  /** @param {string} kind */
  function shotSfxInfo(kind) {
    if (kind === 'shotgun') return { category: 'shotgun' };
    if (kind === 'sniper') return { category: 'sniper' };
    if (kind === 'gauss') return { category: 'light', tags: ['gauss'] };
    if (kind === 'laser') return { category: 'energy', id: 'laser' };
    if (kind === 'plasma') return { category: 'energy', id: 'plasma' };
    if (kind === 'rocket') return { category: 'heavy', tags: ['launcher'] };
    if (kind === 'flare') return { category: 'flare' };
    return { category: 'light' };
  }

  /** @param {BattleEffects} effects */
  function playEffects(effects) {
    for (const cast of effects.casts) {
      ui.mapView?.castAbility(cast.hex, cast.school);
    }
    for (const trigger of effects.bossClips) {
      ui.mapView?.playBossClip(trigger.id, trigger.clip);
    }
    for (const trigger of effects.robotClips) {
      ui.mapView?.playRobotClip(trigger.id, trigger.clip);
    }
    for (const trigger of effects.mobClips) {
      ui.mapView?.playMobClip(trigger.id, trigger.clip);
    }
    for (const moved of effects.moves) {
      ui.mapView?.playPlayerClip(
        'walk',
        mirrorsFacing(moved.facing) ? -1 : 1,
        moved.id,
      );
    }
    if (effects.playerFire) {
      const player = ui.state ? playerOf(ui.state) : null;
      audio.playWeaponFire(weaponInfoFor(player));
    }
    if (effects.playerAttack) attackClip(effects.playerAttack);
    if (effects.playerItem) {
      const player = ui.state ? playerOf(ui.state) : null;
      ui.mapView?.playPlayerClip(
        'item',
        player ? (mirrorsFacing(player.facing) ? -1 : 1) : 1,
      );
    }
    // Projectiles and tracers are drawn first; the renderer delays the impact
    // mark and blast until the projectile reaches the target hex.
    const shotKeys = new Set();
    const shotPlayerId = ui.state ? playerOf(ui.state)?.id : null;
    const heardShooters = new Set();
    for (const shot of effects.shots) {
      // Human NPC shooters had a tracer but no gunshot; the fight read as if
      // they only stood there. Play one sample per shooter per update.
      if (
        shot.actor &&
        shot.actor !== shotPlayerId &&
        !heardShooters.has(shot.actor)
      ) {
        heardShooters.add(shot.actor);
        // A rat bite or a knife swing is not a firearm; the hit sound below
        // owns the impact.
        if (shot.kind !== 'melee' && shot.kind !== 'grenade' && shot.kind !== 'molotov') {
          audio.playWeaponFire(shotSfxInfo(shot.kind));
        }
        ui.mapView?.playHumanClip?.(shot.actor, 'shoot');
      }
      const duration =
        ui.mapView?.tracer(shot.from, shot.to, shot.kind, {
          explode: shot.explode,
        }) ?? effectProfile(shot.kind).duration;
      shotKeys.add(`${shot.to.q},${shot.to.r}`);
      if (shot.explode) {
        const impactSound =
          shot.kind === 'flare'
            ? () => audio.playFlareBurst()
            : () => audio.playExplosion();
        setTimeout(() => {
          if (ui.mapView) impactSound();
        }, duration);
      } else if (
        shot.kind === 'laser' ||
        shot.kind === 'plasma' ||
        shot.kind === 'gauss'
      ) {
        setTimeout(() => {
          if (ui.mapView) audio.playImpact(shot.kind);
        }, duration);
      }
    }
    for (const blast of effects.blasts) {
      const key = `${blast.center.q},${blast.center.r}`;
      // A shot's own tracer already draws its blast at landing time.
      if (shotKeys.has(key)) continue;
      ui.mapView?.blast(blast.center, blast.radius, blast.kind);
      audio.playExplosion();
    }
    // A rocket/grenade should not show its damage number before it lands.
    // Shots carry the target hex; explosion hits within one hex inherit the
    // same flight delay.
    /** @param {BattleHex} hex */
    const delayForHex = (hex) => {
      let delay = 0;
      for (const shot of effects.shots) {
        const duration = effectProfile(shot.kind).duration;
        if (hex.q === shot.to.q && hex.r === shot.to.r) return duration;
        if (shot.explode && hexDistance(hex, shot.to) <= 1) {
          delay = Math.max(delay, duration);
        }
      }
      return delay;
    };
    /**
     * @param {number} delay
     * @param {() => void} fn
     */
    const later = (delay, fn) => {
      if (delay <= 0) {
        fn();
        return;
      }
      setTimeout(() => {
        if (ui.mapView) fn();
      }, delay);
    };
    const localPlayerId = ui.state ? (playerOf(ui.state)?.id ?? null) : null;
    for (const hit of effects.hits) {
      const hitClass = hit.burn
        ? 'anim-burn-tick'
        : hit.flare
          ? 'anim-flare'
          : hit.explosion
            ? 'anim-explosion'
            : hit.crit
              ? 'anim-crit'
              : 'anim-hit';
      later(hit.burn ? 0 : delayForHex(hit.participant.hex), () => {
        ui.mapView?.animateHex(hit.participant.hex, hitClass);
        if (hit.explosion) {
          ui.mapView?.combatFx(hit.participant.hex, 'explosion');
        } else if (hit.melee) {
          ui.mapView?.combatFx(hit.participant.hex, 'slash');
        } else if (!hit.burn) {
          ui.mapView?.combatFx(hit.participant.hex, 'impact');
        }
        // Camera feedback is reserved for damage that matters: the local
        // player getting hit and every explosion. Shaking on every hit to a
        // mob would make a normal burst fire unreadable.
        if (!hit.burn && (hit.explosion || hit.participant.id === localPlayerId)) {
          // v0.84: the whole-field translate shake read as the screen jumping
          // during a skipped turn when an enemy hit landed. Keep the warm
          // impact flash and the local hex/damage feedback; no camera kick.
          impactFlash();
        }
        if (hit.damage !== null) {
          ui.mapView?.floatingLabel(hit.participant.hex, String(hit.damage), 'damage-number');
        }
        if (hit.crit) {
          ui.mapView?.floatingLabel(hit.participant.hex, t('ui.battle.label.crit'), 'crit-label');
          audio.playCrit();
        } else if (!hit.explosion && !hit.flare) {
          // The delayed blast sound owns explosive hits. A melee impact uses
          // the punch/axe/hammer samples; ranged hits keep the synth thud.
          if (hit.melee) {
            const player = ui.state ? playerOf(ui.state) : null;
            const info = hit.meleeActor === localPlayerId ? weaponInfoFor(player) : null;
            audio.playMeleeImpact(info);
          } else {
            audio.playHit();
          }
        }
      });
    }
    for (const target of effects.misses) {
      later(delayForHex(target.hex), () => {
        ui.mapView?.animateHex(target.hex, 'anim-miss');
        ui.mapView?.floatingLabel(target.hex, t('ui.battle.label.miss'), 'miss-label');
        audio.playMiss();
      });
    }
    for (const loot of effects.loot) {
      later(delayForHex(loot.hex), () => {
        ui.mapView?.floatingLabel(loot.hex, loot.text, 'loot-label');
        // The cash-register jingle doubles as a "you got something" cue.
        audio.playSale();
      });
    }
    for (const dead of effects.deaths) {
      later(delayForHex(dead.hex), () => {
        ui.mapView?.animateHex(dead.hex, 'anim-death');
        audio.playDeath();
      });
    }
    for (const healed of effects.heals) {
      flashHeal(healed.id);
      audio.playHeal();
    }
    for (const changed of effects.stances) {
      ui.mapView?.animateStance(changed.id);
      flashPose(changed.id);
      audio.playStance();
    }
    if (effects.reload) {
      const player = ui.state ? playerOf(ui.state) : null;
      audio.playWeaponReload(weaponInfoFor(player));
    }
  }

  /**
   * @param {BattleStateData} state
   * @param {boolean} [animate]
   */
  function handleStateMessage(state, animate = true) {
    const effects = animate
      ? detectEffects(ui.state, state, {
          weaponKindFor: (participant) =>
            weaponEffectKind(weaponInfoFor(participant)),
        })
      : null;
    applyState(state);
    if (effects) playEffects(effects);
  }

  /**
   * @param {BattleStateData} state
   * @param {any} [rewards]
   * @param {number} [delayMs]
   */
  async function showFullResult(state, rewards = null, delayMs = 0) {
    if (resultShown || !state || state.status === 'active') return;
    resultShown = true;
    stopSocket();
    clearMode();

    // Fetch result context in parallel with the animation delay.
    const contextPromise = Promise.all([
      getCharacter().catch(() => ({ status: 0, data: null })),
      getWorld().catch(() => ({ status: 0, data: null })),
      getInventory().catch(() => ({ status: 0, data: null })),
    ]).catch(() => []);

    if (delayMs > 0) {
      await new Promise((resolve) => {
        resultTimer = setTimeout(() => {
          resultTimer = null;
          resolve(undefined);
        }, delayMs);
      });
    }
    if (!el.isConnected) return;

    const [character, world, inventory] = await contextPromise;
    let returnLocationId = state.context?.locationId;
    let cityName = null;
    let hpMax;
    let items = [];
    const char = character?.data?.character;
    if (char) {
      returnLocationId = char.location_id ?? returnLocationId;
      hpMax = char.hp_max;
      const location = world?.data?.locations?.find(
        (/** @type {{ id: string, nameKey?: string }} */ loc) => loc.id === char.location_id,
      );
      cityName = location?.nameKey ? t(location.nameKey) : char.location_id;
    }
    if (inventory?.data?.items) {
      items = inventory.data.items
        .map((/** @type {any} */ row) => row.item)
        .filter(Boolean);
    }

    const dungeonBattle = state.context?.dungeonRunId !== undefined;
    const missionBattle = state.context?.missionRunId !== undefined;
    resultHandle = showBattleResult(el, {
      result: /** @type {'victory' | 'defeat' | 'fled'} */ (state.status),
      rewards: rewards ?? ui.rewards ?? {},
      items,
      cityName,
      hpMax,
      // v0.2-C2b: a dungeon room returns to the dungeon screen (the run decides
      // what happens next), every other battle keeps the location flow.
      // v0.6: mission rooms return to the enlistment-office screen.
      returnKey: missionBattle
        ? 'ui.mission.return'
        : dungeonBattle
          ? 'ui.dungeon.return'
          : 'ui.battle.result.button_return',
      onReturn: () => {
        if (missionBattle) {
          if (state.status === 'defeat') {
            disconnect();
            clearMode();
            options.onMissionFailed?.();
          } else {
            leaveToMission();
          }
          return;
        }
        if (!dungeonBattle) {
          leaveBattle(returnLocationId);
        } else if (state.status === 'defeat') {
          // The server closed the run as 'failed' during sync; the dungeon
          // endpoint only exposes active runs, so the failure screen is shown
          // directly.
          disconnect();
          clearMode();
          options.onDungeonFailed?.();
        } else {
          leaveToDungeon({
            runId: state.context?.dungeonRunId,
            room: state.context?.dungeonRoom,
            status: state.status,
          });
        }
      },
    });
  }

  /** @param {any} action */
  function sendAction(action) {
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      errorEl.textContent = t('ui.battle.ws.offline');
      errorEl.hidden = false;
      return Promise.resolve({ ok: false, error: 'offline' });
    }
    if (pendingAction) return Promise.resolve({ ok: false, error: 'busy' });
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (pendingAction?.timer === timer) {
          pendingAction = null;
          resolve({ ok: false, error: 'offline' });
        }
      }, ACTION_TIMEOUT_MS);
      pendingAction = { resolve, timer };
      socket?.send(JSON.stringify({ type: 'action', action, lang: getLang() }));
    });
  }

  /** @param {string} raw */
  async function handleServerMessage(raw) {
    let message;
    try {
      message = typeof raw === 'string' ? JSON.parse(raw) : null;
    } catch {
      return;
    }
    if (!message || typeof message !== 'object') return;
    if (message.type === 'pong') return;
    if (message.type === 'error') {
      showError(message.error);
      resolvePending({ ok: false, error: message.error });
      return;
    }
    if (message.type === 'end') {
      if (message.rewards) ui.rewards = message.rewards;
      handleStateMessage(message.state, true);
      resolvePending({ ok: true, state: message.state });
      showFullResult(message.state, message.rewards ?? ui.rewards, RESULT_DELAY_MS);
      return;
    }
    if (!message.state) return;
    if (message.rewards) ui.rewards = message.rewards;
    handleStateMessage(message.state, message.type === 'update');
    resolvePending({ ok: true, state: message.state });
    // A finished update is followed by an `end` message carrying this
    // character's own rewards; let that handler open the result overlay.
  }

  function scheduleReconnect() {
    if (!el.isConnected) return;
    if (reconnectAttempts >= MAX_RECONNECTS) {
      setConnectionState('offline', 'ui.battle.ws.reconnect_failed');
      return;
    }
    reconnectAttempts += 1;
    setConnectionState('offline', 'ui.battle.ws.reconnecting');
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, RECONNECT_DELAY_MS);
  }

  function connect() {
    if (!el.isConnected) return;
    if (
      socket &&
      (socket.readyState === WebSocket.OPEN ||
        socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${scheme}//${location.host}/ws/battle/${encodeURIComponent(
      battleId,
    )}?lang=${encodeURIComponent(getLang())}`;
    let ws;
    try {
      ws = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }
    socket = ws;
    setConnectionState('offline');
    ws.onopen = () => {
      if (socket !== ws) return;
      reconnectAttempts = 0;
      setConnectionState('online');
    };
    ws.onmessage = (event) => handleServerMessage(event.data);
    ws.onclose = async (event) => {
      if (socket !== ws) return;
      socket = null;
      if (keepalive !== null) {
        clearInterval(keepalive);
        keepalive = null;
      }
      resolvePending({ ok: false, error: 'offline' });
      setConnectionState('offline');
      if (event.code === 4000) {
        // A finished battle cannot be joined over WS: load its final state over REST.
        const { status, data } = await getBattle(battleId);
        if (status === 200 && data?.state && el.isConnected) {
          ui.rewards = data.rewards ?? null;
          handleStateMessage(data.state, false);
          showFullResult(data.state, ui.rewards);
        }
        return;
      }
      if (event.code !== 1000) scheduleReconnect();
    };
    keepalive = setInterval(() => {
      if (!el.isConnected) {
        disconnect();
        return;
      }
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 30_000);
  }

  /** @param {BattleStateData} state */
  function weaponCategoryOf(state) {
    const player = state ? playerOf(state) : null;
    return weaponInfoFor(player)?.category ?? 'light';
  }

  /** @param {any} action */
  function plannedCost(action) {
    const state = ui.state;
    if (!state) return 0;
    const category = weaponCategoryOf(state);
    switch (action.type) {
      case 'move': {
        const position = playerOf(state)?.position ?? 'stand';
        const key = position === 'run' ? 'moveRun' : position === 'crouch' ? 'moveCrouch' : 'moveStand';
        return apCostOf(state, key, 4);
      }
      // v1.99.7: a planned batch walk costs per remaining step.
      case 'movePath': {
        const position = playerOf(state)?.position ?? 'stand';
        const key = position === 'run' ? 'moveRun' : position === 'crouch' ? 'moveCrouch' : 'moveStand';
        return apCostOf(state, key, 4) * action.path.length;
      }
      case 'shoot':
        return shootApOf(state, category);
      case 'useAbility': {
        const ability = abilityData.abilities.find((entry) => entry.id === action.abilityId);
        return ability?.costAp ?? 0;
      }
      case 'reload': {
        if (category === 'melee') return 0;
        const key = `reload${category.charAt(0).toUpperCase()}${category.slice(1)}`;
        return apCostOf(state, key, 5);
      }
      case 'aim':
        return apCostOf(state, 'aim', 5);
      case 'useItem':
        return apCostOf(state, 'useItem', 8);
      case 'switchWeapon':
        return apCostOf(state, 'switchWeapon', 4);
      case 'fireFlare':
        return apCostOf(state, 'shootFlare', 6);
      case 'setStance':
        if (action.stance === 'cover') return apCostOf(state, 'setStanceCover', 5);
        if (action.stance === 'run') return apCostOf(state, 'setStanceRunEnter', 3);
        return apCostOf(state, 'setStanceStandCrouch', 3);
      default:
        return 0;
    }
  }

  /** @param {any} action */
  function plannedLabel(action) {
    const state = ui.state;
    switch (action.type) {
      case 'move':
        return t('ui.battle.plan.move');
      // v1.99.7: a planned batch walk shows as one move entry.
      case 'movePath':
        return t('ui.battle.plan.move');
      case 'shoot': {
        if (action.to && !action.targetId) {
          return t('ui.battle.plan.ground', { q: action.to.q, r: action.to.r });
        }
        const target = state?.participants.find((p) => p.id === action.targetId);
        const player = state?.participants.find((p) => p.kind === 'player');
        const melee = player ? weaponInfoFor(player)?.category === 'melee' : false;
        return t(melee ? 'ui.battle.plan.melee' : 'ui.battle.plan.shoot', {
          target: target ? participantName(target) : action.targetId,
        });
      }
      case 'useAbility': {
        const ability = abilityData.abilities.find((entry) => entry.id === action.abilityId);
        return ability ? t(ability.nameKey) : action.abilityId;
      }
      case 'reload':
        return t('ui.battle.plan.reload');
      case 'useItem':
        return t('ui.battle.plan.item');
      case 'throw':
        return t('ui.battle.plan.throw');
      case 'fireFlare':
        return t('ui.battle.plan.flare');
      case 'switchWeapon':
        return t('ui.battle.plan.weapon');
      case 'aim':
        return t('ui.battle.plan.aim');
      case 'setStance':
        return t(`ui.battle.position.${action.stance}`);
      default:
        return action.type;
    }
  }

  function renderPlan() {
    planEl.hidden = !ui.tactical;
    if (!ui.tactical) return;
    planTitleEl.textContent = t('ui.battle.plan.title');
    planClearEl.textContent = t('ui.battle.plan.clear');
    planClearEl.disabled = ui.plan.length === 0;
    planListEl.replaceChildren();
    let total = 0;
    for (const [index, entry] of ui.plan.entries()) {
      total += entry.cost;
      const chip = document.createElement('span');
      chip.className = 'battle-plan-chip';
      chip.dataset.index = String(index);
      chip.textContent = `${index + 1}. ${entry.label} [${entry.cost}]`;
      planListEl.append(chip);
    }
    planTotalEl.textContent = t('ui.battle.plan.total', {
      count: ui.plan.length,
      ap: total,
    });
  }

  /** @param {any} action */
  function queuePlannedAction(action) {
    const cost = plannedCost(action);
    ui.plan.push({ action, cost, label: plannedLabel(action) });
    clearMode();
    renderPlan();
    hintEl.textContent = t('ui.battle.plan.hint', { count: ui.plan.length });
    redraw();
    return true;
  }

  function clearPlan() {
    ui.plan = [];
    renderPlan();
  }

  function removeLastPlanned() {
    if (ui.plan.length === 0) return;
    ui.plan.pop();
    renderPlan();
    hintEl.textContent = t('ui.battle.plan.hint', { count: ui.plan.length });
  }

  async function executePlan(endTurn = true) {
    if (!ui.state || ui.state.status !== 'active' || planBusy) return false;
    planBusy = true;
    try {
      const actions = ui.plan.map((entry) => entry.action);
      if (endTurn) actions.push({ type: 'endTurn' });
      if (actions.length === 0) return true;
      hintEl.textContent = t('ui.battle.enemy_turn');
      const { status, data } = await postBattleActions(battleId, actions, getLang()).catch(() => ({
        status: 0,
        data: null,
      }));
      if (!data) {
        showError('offline');
        return false;
      }
      if (data.state) handleStateMessage(data.state, true);
      if (status === 200 && data.ok) {
        clearPlan();
        clearMode();
        redraw();
        return true;
      }
      showError(data.error ?? 'invalid_action');
      if (data.state) handleStateMessage(data.state, true);
      clearPlan();
      redraw();
      return false;
    } finally {
      planBusy = false;
    }
  }

  /**
   * @param {any} action
   * @param {{ keepTarget?: string }} [options]
   */
  async function doAction(action, options = {}) {
    clearError();
    if (action.type !== 'endTurn') disarmEndTurn();
    if (!ui.state || ui.state.status !== 'active') return false;
    // v0.17: tactical mode collects the whole plan locally and submits it in
    // one batch. v1.89: there is no flee action any more — escape happens
    // through endTurn inside the escape zone (server-side).
    if (ui.tactical) {
      if (action.type === 'endTurn') return executePlan(true);
      return queuePlannedAction(action);
    }
    // The enemy turn is resolved on the server before the update is broadcast;
    // this hint is visible only during that short round trip.
    if (action.type === 'endTurn') {
      hintEl.textContent = t('ui.battle.enemy_turn');
      // Clear attack/move modes BEFORE the enemy update arrives: a redraw
      // after the state update cancels the mob walk tween, so the enemy
      // tokens would snap or stay on their old hex until the next click.
      clearMode();
    }
    const result = await sendAction(action);
    if (result.ok) {
      // handleServerMessage already applied the broadcast state and effects.
      if (result.state && result.state !== ui.state) applyState(result.state);
      const keptTarget = options.keepTarget
        ? ui.state?.participants.find(
            (p) => p.id === options.keepTarget && p.kind === 'mob' && p.hp > 0,
          )
        : null;
      const player = ui.state ? playerOf(ui.state) : null;
      if (
        keptTarget &&
        player &&
        ui.state.status === 'active' &&
        player.ap >=
          shootApOf(
            ui.state,
            weaponInfoFor(player)?.category ?? 'light',
          )
      ) {
        // Stay in attack mode so the next zone click is another strike.
        ui.mode = 'shoot';
        ui.selected = keptTarget.hex;
        ui.pendingTarget = keptTarget.id;
        zonesEl.hidden = false;
        itemsEl.hidden = true;
        redraw();
        return true;
      }
      // The WS broadcast already redrew the state. Only redraw again when
      // clearing a mode changes the highlights/zones the player sees.
      const hadMode = ui.mode !== 'idle' || !zonesEl.hidden;
      clearMode();
      if (action.type === 'useItem' || action.type === 'switchWeapon') {
        void loadWeaponBurst();
      }
      if (hadMode || !result.state) redraw();
      return true;
    }
    showError(result.error ?? 'invalid_action');
    redrawIfChanged();
    return false;
  }

  /**
   * @param {string} mode
   * @param {string | null} [itemId]
   */
  async function enterMode(mode, itemId = null) {
    clearError();
    if (ui.mode === mode && mode !== 'throw') {
      clearMode();
      redraw();
      return;
    }
    const { status, data } = await getBattleHighlight(battleId, mode, itemId);
    if (status !== 200 || !data) {
      showError('battle_finished');
      return;
    }
    ui.mode = mode;
    ui.pendingTarget = null;
    ui.selected = null;
    if (mode === 'throw') {
      ui.throwTarget = null;
      ui.mapView?.setAreaPreview?.(null);
    }
    zonesEl.hidden = true;
    itemsEl.hidden = true;
    if (mode === 'move') {
      ui.reachable = new Set(data.reachable ?? []);
      ui.los = null;
    } else {
      ui.los = new Set(data.los ?? []);
      ui.reachable = null;
    }
    redraw();
  }

  /** @param {BattleHex} hex */
  function findMobAt(hex) {
    const me = ui.state ? playerOf(ui.state) : null;
    return ui.state?.participants.find((p) => {
      if (p.hp <= 0 || p.hex.q !== hex.q || p.hex.r !== hex.r) return false;
      // v0.21: friendly NPCs share the player side, so they must not become
      // attack targets just because they use the mob participant kind.
      return Boolean(me && sideOfParticipant(p) !== sideOfParticipant(me));
    });
  }

  /** v0.16: healing abilities may target the caster or an ally. */
  /** @param {BattleHex} hex */
  function findAnyParticipantAt(hex) {
    return ui.state?.participants.find(
      (p) => p.hp > 0 && p.hex.q === hex.q && p.hex.r === hex.r,
    );
  }

  /** @param {BattleHex} hex */
  function findForageAt(hex) {
    return (ui.state?.forageables ?? []).find(
      (patch) => !patch.gathered && patch.hex.q === hex.q && patch.hex.r === hex.r,
    );
  }

  /** @param {BattleHex} hex */
  function findCrateAt(hex) {
    return (ui.state?.crates ?? []).find(
      (crate) =>
        !crate.opened && crate.hex.q === hex.q && crate.hex.r === hex.r,
    );
  }

  /** @param {BattleHex} hex */
  async function beginAttackAt(hex) {
    if (!ui.state || ui.busy) return;
    const target = findMobAt(hex);
    if (!target) return;
    const player = playerOf(ui.state);
    if (!player?.equipment?.weaponId) {
      showError('no_weapon');
      redraw();
      return;
    }
    const category = weaponInfoFor(player)?.category;
    if (category === 'flare') {
      // A flare gun has no normal shot action. Clicking a target with it in
      // hand fires the flare at that hex instead of showing a dead-end error.
      void doAction({ type: 'fireFlare', to: hex });
      return;
    }
    if (player.ap < shootApOf(ui.state, category ?? 'light')) {
      showError('not_enough_ap');
      redraw();
      return;
    }
    ui.busy = true;
    try {
      if (ui.mode !== 'shoot') {
        await enterMode('shoot');
        if (ui.mode !== 'shoot') return;
      }
      ui.selected = hex;
      ui.pendingTarget = target.id;
      zonesEl.hidden = false;
      itemsEl.hidden = true;
      redraw();
    } finally {
      ui.busy = false;
    }
  }

  /** @param {BattleHex} hex */
  async function moveToHex(hex) {
    if (!ui.state || ui.busy) return;
    const player = playerOf(ui.state);
    if (!player) return;
    const key = `${hex.q},${hex.r}`;
    if (`${player.hex.q},${player.hex.r}` === key) {
      redraw();
      return;
    }

    ui.busy = true;
    clearError();
    try {
      // Idle clicks do not preload the move highlight, so ask the server for
      // the current reachable set before building the BFS path.
      let reachable = ui.reachable;
      if (!reachable) {
        const { status, data } = await getBattleHighlight(battleId, 'move');
        if (status !== 200 || !data) {
          showError('battle_finished');
          return;
        }
        reachable = new Set(data.reachable ?? []);
      }
      if (!reachable.has(key)) {
        showError('not_reachable');
        return;
      }
      // The server moves one adjacent hex per action: walk the BFS path.
      const path = buildPath(player.hex, hex, reachable);
      if (!path || path.length === 0) {
        showError('not_reachable');
        return;
      }
      // v1.99.7: the whole walk goes as one movePath action — one round trip
      // instead of one per hex; the server charges AP per step and stops
      // when the pool runs out.
      clearMode();
      const ok = await doAction({ type: 'movePath', path });
      if (!ok) return;
      // Hold input while the route tween replays so the token cannot be
      // reordered mid-stride; no redraw here (it would snap the walk).
      if (path.length > 1) await sleep(path.length * PLAYER_MOVE_MS);
      ui.mapView?.resetPlayerClip();
    } finally {
      ui.busy = false;
      redrawIfChanged();
    }
  }

  /**
   * @param {BattleHex} hex
   * @param {MouseEvent | null} [event]
   */
  /** @param {BattleHex} hex
   * @param {MouseEvent | null} [event] */
  function handleHexClick(hex, event = null) {
    if (!ui.state || ui.busy) return;
    // A finished drag-pan must not also count as a click on the hex it ended on.
    if (suppressClickUntil > 0 && performance.now() < suppressClickUntil) return;
    ui.selected = hex;

    // v0.17: Ctrl+click fires at the hex instead of ordering a move. An
    // occupied hex is resolved as a normal shot by the server.
    if (event?.ctrlKey && ui.mode === 'idle') {
      void doAction({ type: 'shoot', to: hex });
      return;
    }

    // Clicking a live mob directly starts an attack without the toolbar button.
    if (ui.mode === 'idle') {
      if (findMobAt(hex)) {
        void beginAttackAt(hex);
        return;
      }
      const crate = findCrateAt(hex);
      if (crate) {
        const player = playerOf(ui.state);
        if (player && hexDistance(player.hex, hex) <= 1) {
          void doAction({ type: 'openCrate', crateId: crate.id });
        } else {
          // Walk to the crate first; the next click opens it.
          void moveToHex(hex);
        }
        return;
      }
      const patch = findForageAt(hex);
      if (patch) {
        const player = playerOf(ui.state);
        if (player && hexDistance(player.hex, hex) <= 1) {
          void doAction({ type: 'gather', forageableId: patch.id });
        } else {
          // Walk to the mushroom patch first; the next click gathers it.
          void moveToHex(hex);
        }
        return;
      }
      // An empty hex is a move order: no separate "move mode" click needed.
      void moveToHex(hex);
      return;
    }

    if (ui.mode === 'move') {
      void moveToHex(hex);
      return;
    }

    if (ui.mode === 'throw' && ui.throwItem) {
      // First click aims and shows the blast radius; the same hex (or the
      // confirm button) throws. This makes friendly fire a deliberate choice.
      if (
        ui.throwTarget &&
        ui.throwTarget.q === hex.q &&
        ui.throwTarget.r === hex.r
      ) {
        confirmThrow();
        return;
      }
      ui.throwTarget = { q: hex.q, r: hex.r };
      ui.mapView?.setAreaPreview?.(hex, ui.throwItem.radius ?? 1);
      showThrowConfirm(hex);
      return;
    }

    if (ui.mode === 'flare') {
      clearMode();
      void doAction({ type: 'fireFlare', to: hex });
      return;
    }

    if (ui.mode === 'ground') {
      clearMode();
      void doAction({ type: 'shoot', to: hex });
      return;
    }

    if (ui.mode === 'ability' && ui.abilityId) {
      const ability = abilityData.abilities.find((entry) => entry.id === ui.abilityId);
      if (ability?.targeting === 'hex') {
        // Area abilities need a deliberate second click: the first shows the
        // radius so friendly fire is a conscious choice.
        if (
          ui.abilityTarget &&
          ui.abilityTarget.q === hex.q &&
          ui.abilityTarget.r === hex.r
        ) {
          const abilityId = ui.abilityId;
          const to = { q: hex.q, r: hex.r };
          clearMode();
          void doAction({ type: 'useAbility', abilityId, to });
          return;
        }
        ui.abilityTarget = { q: hex.q, r: hex.r };
        ui.mapView?.setAreaPreview?.(hex, ability.radius ?? 1);
        return;
      }
      const target = ability?.heal ? findAnyParticipantAt(hex) : findMobAt(hex);
      if (!target) {
        showError('invalid_ability_target');
        return;
      }
      const abilityId = ui.abilityId;
      clearMode();
      void doAction({ type: 'useAbility', abilityId, targetId: target.id });
      return;
    }

    if (ui.mode === 'shoot') {
      const target = findMobAt(hex);
      if (!target) {
        redraw();
        return;
      }
      // v0.53: the first click selects the target, the second fires at the zone
      // the player is holding (W head / A or D arms / X legs, torso otherwise).
      if (ui.pendingTarget === target.id && !ui.busy) {
        zonesEl.hidden = true;
        ui.busy = true;
        void doAction(
          { type: 'shoot', targetId: target.id, zone: ui.aimZone },
          { keepTarget: target.id },
        )
          .then((ok) => {
            if (!ok) {
              zonesEl.hidden = false;
              redraw();
            }
          })
          .finally(() => {
            ui.busy = false;
          });
        return;
      }
      ui.pendingTarget = target.id;
      zonesEl.hidden = false;
      itemsEl.hidden = true;
      redraw();
      return;
    }
    redraw();
  }

  /** @param {string} current */
  function nextStance(current) {
    const idx = STANCE_CYCLE.indexOf(current);
    return STANCE_CYCLE[(idx + 1) % STANCE_CYCLE.length];
  }

  function confirmThrow() {
    const item = ui.throwItem;
    const target = ui.throwTarget;
    if (!item || !target) return;
    clearMode();
    void doAction({
      type: 'throw',
      itemId: item.itemId,
      inventoryId: item.inventoryId,
      to: target,
    });
  }

  /** @param {BattleHex} hex */
  function showThrowConfirm(hex) {
    const item = ui.throwItem;
    if (!item) return;
    itemsEl.replaceChildren();
    const title = document.createElement('p');
    title.className = 'battle-side-title';
    title.textContent = t(
      item.barrier
        ? 'ui.battle.items.barrier_confirm_title'
        : 'ui.battle.items.throw_confirm_title',
      {
        item: t(item.nameKey ?? item.itemId),
      },
    );
    const coords = document.createElement('p');
    coords.className = 'location-meta';
    coords.textContent = t('ui.battle.items.throw_confirm_hex', {
      q: hex.q,
      r: hex.r,
    });
    const confirm = document.createElement('button');
    confirm.className = 'btn btn-secondary battle-item-btn';
    confirm.textContent = t(
      item.barrier ? 'ui.battle.items.barrier_confirm' : 'ui.battle.items.throw_confirm',
    );
    confirm.addEventListener('click', confirmThrow);
    const cancel = document.createElement('button');
    cancel.className = 'btn battle-item-close';
    cancel.textContent = t('ui.battle.button.close');
    cancel.addEventListener('click', () => {
      clearMode();
      redraw();
    });
    itemsEl.append(title, coords, confirm, cancel);
    itemsEl.hidden = false;
  }

  async function openThrowables() {
    clearError();
    clearMode();
    const player = playerOf(ui.state);
    if (!player) return;
    const { status, data } = await getInventory();
    if (status !== 200 || !data) {
      showError('unknown_item');
      return;
    }
    const throwables = data.items.filter(
      (/** @type {any} */ row) => row.item?.type === 'throwable' && row.qty > 0,
    );
    itemsEl.replaceChildren();
    const title = document.createElement('p');
    title.className = 'battle-side-title';
    title.textContent = t('ui.battle.items.throw_title');
    itemsEl.append(title);
    if (throwables.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = t('ui.battle.items.throw_empty');
      itemsEl.append(empty);
    }
    for (const row of throwables) {
      const btn = document.createElement('button');
      btn.className = 'btn btn-secondary battle-item-btn';
      btn.textContent = `${t(row.item.nameKey)} ×${row.qty}`;
      if (row.item.descriptionKey) btn.title = t(row.item.descriptionKey);
      btn.addEventListener('click', () => {
        itemsEl.hidden = true;
        ui.throwItem = {
          itemId: row.itemId,
          inventoryId: row.inventoryId,
          nameKey: row.item.nameKey,
          barrier: Boolean(row.item.barrier),
          radius: row.item.barrier ? 0 : (row.item.effect?.radius ?? 1),
        };
        ui.throwTarget = null;
        void enterMode('throw', row.itemId);
      });
      itemsEl.append(btn);
    }
    const close = document.createElement('button');
    close.className = 'btn battle-item-close';
    close.textContent = t('ui.battle.button.close');
    close.addEventListener('click', () => {
      itemsEl.hidden = true;
    });
    itemsEl.append(close);
    itemsEl.hidden = false;
    zonesEl.hidden = true;
  }

  async function openItems() {
    clearError();
    clearMode();
    const player = playerOf(ui.state);
    if (!player) return;
    const { status, data } = await getInventory();
    if (status !== 200 || !data) {
      showError('unknown_item');
      return;
    }
    const usable = data.items.filter(
      (/** @type {any} */ row) =>
        row.item &&
        row.item.type === 'consumable' &&
        ((row.item.effect?.heal ?? 0) > 0 ||
          (row.item.effect?.cure?.length ?? 0) > 0 ||
          Boolean(row.item.effect?.buff)),
    );
    itemsEl.replaceChildren();
    const title = document.createElement('p');
    title.className = 'battle-side-title';
    title.textContent = t('ui.battle.items.title');
    itemsEl.append(title);
    if (usable.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = t('ui.battle.items.empty');
      itemsEl.append(empty);
    }
    for (const row of usable) {
      const btn = document.createElement('button');
      btn.className = 'btn btn-secondary battle-item-btn';
      btn.textContent = `${t(row.item.nameKey)} ×${row.qty}`;
      btn.addEventListener('click', () => {
        itemsEl.hidden = true;
        doAction({ type: 'useItem', itemId: row.itemId, inventoryId: row.inventoryId });
      });
      itemsEl.append(btn);
    }
    const close = document.createElement('button');
    close.className = 'btn battle-item-close';
    close.textContent = t('ui.battle.button.close');
    close.addEventListener('click', () => {
      itemsEl.hidden = true;
    });
    itemsEl.append(close);
    itemsEl.hidden = false;
    zonesEl.hidden = true;
  }

  /** @param {any} ability */
  function activateAbility(ability) {
    if (ability.targeting === 'self') {
      itemsEl.hidden = true;
      void doAction({ type: 'useAbility', abilityId: ability.id });
      return;
    }
    ui.abilityId = ability.id;
    ui.mode = 'ability';
    itemsEl.hidden = true;
    redraw();
  }

  function openAbilities() {
    clearError();
    clearMode();
    const player = playerOf(ui.state);
    if (!player) return;
    itemsEl.replaceChildren();
    const title = document.createElement('p');
    title.className = 'battle-side-title';
    title.textContent = t('ui.battle.abilities.title');
    itemsEl.append(title);
    if (!abilityData.available || abilityData.abilities.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = t('ui.battle.abilities.empty');
      itemsEl.append(empty);
    }
    let lastSource = null;
    for (const ability of abilityData.abilities) {
      if (ability.source && ability.source !== lastSource) {
        lastSource = ability.source;
        const sourceTitle = document.createElement('p');
        sourceTitle.className = 'battle-side-title';
        sourceTitle.textContent = t(`ui.battle.abilities.source.${ability.source}`);
        itemsEl.append(sourceTitle);
      }
      const cooldown = player.abilityCooldowns?.[ability.id] ?? 0;
      const btn = document.createElement('button');
      btn.className = 'btn btn-secondary battle-item-btn battle-ability-btn';
      const label = `${t(ability.nameKey)} · ${t('ui.battle.abilities.cost', {
        ap: ability.costAp,
        psi: ability.costPsi,
      })}${cooldown > 0
        ? ` · ${t('ui.battle.abilities.cooldown', { n: cooldown })}`
        : ''}${ability.targeting === 'hex'
        ? ` · ${t('ui.battle.abilities.radius_hint', { n: ability.radius ?? 1 })}`
        : ''}`;
      if (ability.iconImage) {
        const icon = document.createElement('img');
        icon.className = 'ui-icon battle-ability-icon';
        icon.src = ability.iconImage;
        icon.alt = '';
        btn.append(icon);
      } else {
        btn.append(document.createTextNode(`${ability.icon} `));
      }
      btn.append(document.createTextNode(label));
      btn.title = t(ability.descriptionKey);
      btn.disabled =
        cooldown > 0 ||
        player.ap < ability.costAp ||
        (player.psi ?? 0) < ability.costPsi;
      btn.addEventListener('click', () => {
        activateAbility(ability);
      });
      itemsEl.append(btn);
    }
    const close = document.createElement('button');
    close.className = 'btn battle-item-close';
    close.textContent = t('ui.battle.button.close');
    close.addEventListener('click', () => {
      itemsEl.hidden = true;
    });
    itemsEl.append(close);
    itemsEl.hidden = false;
    zonesEl.hidden = true;
  }

  async function openWeapons() {
    clearError();
    // Opening a support panel must cancel a stale shoot/move/ground mode. The
    // panel hides the zone picker but used to leave ui.mode, so closing it left
    // the map in shoot mode and empty-hex clicks no longer moved the player.
    clearMode();
    const player = playerOf(ui.state);
    if (!player) return;
    const { status, data } = await getInventory();
    if (status !== 200 || !data) {
      showError('unknown_item');
      return;
    }
    const weapons = data.items.filter(
      (/** @type {any} */ row) =>
        row.item?.type === 'weapon' &&
        row.inventoryId !== player.equipment.weaponInventoryId,
    );
    itemsEl.replaceChildren();
    const title = document.createElement('p');
    title.className = 'battle-side-title';
    title.textContent = t('ui.battle.weapons.title');
    itemsEl.append(title);
    const currentInfo = weaponInfoFor(player);
    const current = document.createElement('p');
    current.className = 'battle-weapon-current';
    current.textContent = player.equipment.weaponId
      ? t('ui.battle.weapons.current', {
          weapon: currentInfo?.nameKey
            ? t(currentInfo.nameKey)
            : player.equipment.weaponId,
        })
      : t('ui.battle.weapons.current_none');
    itemsEl.append(current);
    if (weapons.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = t('ui.battle.weapons.empty');
      itemsEl.append(empty);
    }
    for (const row of weapons) {
      const btn = document.createElement('button');
      btn.className = 'btn btn-secondary battle-item-btn';
      const ammoType = row.item.ammoType;
      btn.textContent = ammoType
        ? `${t(row.item.nameKey)} · ${t(`item.ammo_${ammoType}.name`)}`
        : t(row.item.nameKey);
      btn.addEventListener('click', () => {
        itemsEl.hidden = true;
        doAction({ type: 'switchWeapon', itemId: row.itemId, inventoryId: row.inventoryId });
      });
      itemsEl.append(btn);
    }
    const close = document.createElement('button');
    close.className = 'btn battle-item-close';
    close.textContent = t('ui.battle.button.close');
    close.addEventListener('click', () => {
      itemsEl.hidden = true;
    });
    itemsEl.append(close);
    itemsEl.hidden = false;
    zonesEl.hidden = true;
  }

  /** @param {string} locationId */
  function leaveBattle(locationId) {
    disconnect();
    clearMode();
    options.onAbandoned?.(locationId);
  }

  // v0.2-C2b: the dungeon screen refetches the run itself, so only the transport
  // and the map view are torn down here. The context tells the router which room
  // was just resolved (a victory marks it as cleared).
  /** @param {any} info */
  function leaveToDungeon(info) {
    disconnect();
    clearMode();
    options.onDungeonReturn?.(info);
  }

  // v0.6: mission rooms use the same transport teardown; the missions screen
  // re-reads the run itself.
  function leaveToMission() {
    disconnect();
    clearMode();
    options.onMissionReturn?.();
  }

  skipBtn.addEventListener('click', async () => {
    if (!ui.state || ui.busy) return;
    const actorId = ui.state.currentActorId;
    const actor = ui.state.participants.find((p) => p.id === actorId);
    if (!actor) return;
    ui.busy = true;
    clearError();
    const { status, data } = await postBattleSkip(battleId, actor.id, getLang());
    ui.busy = false;
    if (status === 200 && data?.state) {
      if (data.rewards) ui.rewards = data.rewards;
      handleStateMessage(data.state, true);
      if (data.state.status !== 'active') {
        showFullResult(data.state, data.rewards ?? ui.rewards, RESULT_DELAY_MS);
      }
      return;
    }
    showError(data?.error ?? 'skip_too_early');
  });

  logButton.addEventListener('click', () => {
    logEl.scrollTop = logEl.scrollHeight;
    ui.logView.dirty = false;
    logButton.hidden = true;
  });
  const logPanelEl = /** @type {HTMLElement} */ (el.querySelector('.battle-log-panel'));
  const logToggleEl = /** @type {HTMLElement} */ (el.querySelector('[data-log-toggle]'));
  logToggleEl.addEventListener('click', () => {
    const show = logPanelEl.hidden === true;
    logPanelEl.hidden = !show;
    logToggleEl.classList.toggle('active', show);
    if (show) {
      logEl.scrollTop = logEl.scrollHeight;
      ui.logView.dirty = false;
      logButton.hidden = true;
    }
  });
  for (const filterBtn of logFilterButtons) {
    filterBtn.addEventListener('click', () => {
      ui.logView.filter = filterBtn.dataset.filter ?? 'all';
      ui.logView.lastLength = 0;
      ui.logView.dirty = false;
      logEl.replaceChildren();
      logButton.hidden = true;
      for (const other of logFilterButtons) {
        other.classList.toggle('active', other === filterBtn);
      }
      redraw();
    });
  }
  muteBtn.addEventListener('click', () => {
    audio.toggleMuted();
    renderMute();
  });

  // v0.53: a 32x16 field is wider than the column on 1920 screens. Drag the
  // field or use the wheel to travel horizontally instead of hunting for the
  // scrollbar under the map.
  /** @type {{ id: number, x: number, y: number, left: number, top: number, moved: boolean } | null} */
  let panState = null;
  const canPan = () =>
    mapWrap.scrollWidth > mapWrap.clientWidth + 1 ||
    mapWrap.scrollHeight > mapWrap.clientHeight + 1;
  mapWrap.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    if (!canPan()) return;
    panState = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: mapWrap.scrollLeft,
      top: mapWrap.scrollTop,
      moved: false,
    };
  });
  mapWrap.addEventListener('pointermove', (event) => {
    if (!panState || event.pointerId !== panState.id) return;
    const dx = event.clientX - panState.x;
    const dy = event.clientY - panState.y;
    if (!panState.moved && Math.max(Math.abs(dx), Math.abs(dy)) < 5) return;
    panState.moved = true;
    mapWrap.scrollLeft = panState.left - dx;
    mapWrap.scrollTop = panState.top - dy;
    mapWrap.classList.add('is-panning');
    mapWrap.setPointerCapture?.(event.pointerId);
  });
  /** @param {PointerEvent} event */
  const endPan = (event) => {
    if (!panState || event.pointerId !== panState.id) return;
    if (panState.moved) suppressClickUntil = performance.now() + 300;
    mapWrap.classList.remove('is-panning');
    panState = null;
  };
  mapWrap.addEventListener('pointerup', endPan);
  mapWrap.addEventListener('pointercancel', endPan);
  // Keep the floating attack picker pinned to the target while the board pans.
  mapWrap.addEventListener('scroll', () => positionZonePicker(), { passive: true });
  window.addEventListener('resize', () => {
    if (!el.isConnected) return;
    positionZonePicker();
  });
  mapWrap.addEventListener(
    'wheel',
    (event) => {
      const horizontalOverflow = mapWrap.scrollWidth > mapWrap.clientWidth + 1;
      const verticalOverflow = mapWrap.scrollHeight > mapWrap.clientHeight + 1;
      if (!horizontalOverflow && !verticalOverflow) return;
      const wantsHorizontal =
        horizontalOverflow && (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY));
      if (wantsHorizontal) {
        const delta = event.deltaX !== 0 ? event.deltaX : event.deltaY;
        if (delta === 0) return;
        event.preventDefault();
        mapWrap.scrollLeft += delta;
        return;
      }
      if (verticalOverflow) {
        if (event.deltaY === 0) return;
        event.preventDefault();
        mapWrap.scrollTop += event.deltaY;
        return;
      }
      const delta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      if (delta === 0) return;
      event.preventDefault();
      mapWrap.scrollLeft += delta;
    },
    { passive: false },
  );

  ammoSelect.addEventListener('change', () => {
    if (!ammoSelect.value) return;
    void doAction({ type: 'selectAmmo', itemId: ammoSelect.value });
  });

  /** @param {HTMLButtonElement} button */
  function toggleTactical(button) {
    ui.tactical = !ui.tactical;
    if (!ui.tactical) clearPlan();
    button.classList.toggle('active', ui.tactical);
    // v0.85: update only the label span; replacing textContent used to
    // destroy the button icon and the AP cost badge, then change width.
    const label = button.querySelector('.battle-btn-label');
    if (label) {
      label.textContent = ui.tactical
        ? t('ui.battle.button.tactical_off')
        : t('ui.battle.button.tactical');
    }
    renderPlan();
    redraw();
  }

  for (const btn of /** @type {NodeListOf<HTMLButtonElement>} */ (
    el.querySelectorAll('.battle-card-tool')
  )) {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      const action = btn.dataset.action;
      if (action === 'tactical') toggleTactical(btn);
    });
  }

  buttonsEl.addEventListener('click', (event) => {
    const btn = /** @type {HTMLButtonElement | null} */ (
      /** @type {Element} */ (event.target).closest('.battle-btn')
    );
    if (!btn || btn.disabled) return;
    const action = btn.dataset.action;
    const player = playerOf(ui.state);
    switch (action) {
      case 'move':
        enterMode('move');
        break;
      case 'shoot':
        enterMode('shoot');
        break;
      case 'ground':
        ui.mode = 'ground';
        ui.pendingTarget = null;
        ui.selected = null;
        clearError();
        redraw();
        break;
      case 'throw':
        openThrowables();
        break;
      case 'flare':
        enterMode('flare');
        break;
      case 'aim':
        doAction({ type: 'aim' });
        break;
      case 'stance':
        doAction({
          type: 'setStance',
          stance: nextStance(player?.position ?? 'stand'),
        });
        break;
      case 'stance_stand':
        doAction({ type: 'setStance', stance: 'stand' });
        break;
      case 'stance_crouch':
        doAction({ type: 'setStance', stance: 'crouch' });
        break;
      case 'stance_run':
        doAction({ type: 'setStance', stance: 'run' });
        break;
      case 'stance_cover':
        doAction({ type: 'setStance', stance: 'cover' });
        break;
      case 'reload':
        doAction({ type: 'reload' });
        break;
      case 'item':
        openItems();
        break;
      case 'weapon':
        openWeapons();
        break;
      case 'ability':
        openAbilities();
        break;
      case 'tactical':
        toggleTactical(/** @type {HTMLButtonElement} */ (btn));
        break;
      case 'end_turn':
        doAction({ type: 'endTurn' });
        break;
      default:
        break;
    }
  });

  zonesEl.addEventListener('click', (event) => {
    const btn = /** @type {Element} */ (event.target).closest('button');
    if (!btn) return;
    const zone = btn.dataset.zone;
    if (zone === 'cancel') {
      // Closing the zone picker must also leave attack mode; otherwise a
      // hidden picker left ui.mode = 'shoot' and empty-hex clicks stopped
      // ordering moves.
      clearMode();
      redraw();
      return;
    }
    if (!ui.pendingTarget || ui.busy) return;
    const targetId = ui.pendingTarget;
    zonesEl.hidden = true;
    ui.busy = true;
    doAction({ type: 'shoot', targetId, zone }, { keepTarget: targetId })
      .then((ok) => {
        if (!ok) {
          zonesEl.hidden = false;
          redraw();
        }
      })
      .finally(() => {
        ui.busy = false;
      });
  });

  async function loadWeaponBurst() {
    const { status, data } = await getInventory().catch(() => ({ status: 0, data: null }));
    if (status !== 200 || !data?.items) return;
    ui.inventory = data.items;
    for (const row of data.items) {
      if (row.item?.type !== 'weapon') continue;
      const info = {
        id: row.item.id,
        item: row.item,
        baseItem: row.baseItem ?? null,
        inventoryId: row.inventoryId,
        burst: row.item.burst ?? 1,
        category: row.item.weaponCategory,
        nameKey: row.item.nameKey,
        tags: row.item.tags ?? [],
      };
      weaponBurst.set(row.inventoryId, info);
      weaponBurstById.set(row.item.id, info);
    }
    redraw();
  }

  async function loadAbilities() {
    const { status, data } = await getAbilities().catch(() => ({ status: 0, data: null }));
    if (status !== 200 || !data) return;
    abilityData = data;
    redraw();
  }

  planClearEl.addEventListener('click', () => {
    clearPlan();
    redraw();
  });

  /**
   * v0.59: shows the "press E again" confirmation in the hint line and clears
   * itself if the player does something else instead.
   */
  function showEndTurnHint() {
    hintEl.textContent = t('ui.battle.hotkey.end_turn_confirm');
    hintEl.classList.add('battle-hint-warning');
    if (endTurnHintTimer !== null) clearTimeout(endTurnHintTimer);
    endTurnHintTimer = setTimeout(() => {
      endTurnHintTimer = null;
      hintEl.classList.remove('battle-hint-warning');
      if (hintEl.textContent === t('ui.battle.hotkey.end_turn_confirm')) {
        hintEl.textContent = '';
      }
    }, 2500);
  }

  /** Drops a pending end-turn confirmation (another action makes it stale). */
  function disarmEndTurn() {
    if (endTurnArmedUntil === 0) return;
    endTurnArmedUntil = 0;
    hintEl.classList.remove('battle-hint-warning');
    if (hintEl.textContent === t('ui.battle.hotkey.end_turn_confirm')) {
      hintEl.textContent = '';
    }
  }

  /** The first E press arms, a second one inside 2.5 s ends the turn. */
  function requestEndTurn() {
    if (Date.now() < endTurnArmedUntil) {
      disarmEndTurn();
      void doAction({ type: 'endTurn' });
      return;
    }
    endTurnArmedUntil = Date.now() + 2500;
    showEndTurnHint();
  }

  /** @param {KeyboardEvent} event */
  function onBattleKeydown(event) {
    if (!el.isConnected) {
      document.removeEventListener('keydown', onBattleKeydown);
      return;
    }
    const target = /** @type {HTMLElement | null} */ (event.target);
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    if (!ui.state || ui.state.status !== 'active') return;
    const player = playerOf(ui.state);
    if (!player || ui.state.currentActorId !== player.id) return;
    // Hotkeys are physical keys: `event.key` is Cyrillic on a Russian layout
    // ('у', 'к', 'г'), so letter shortcuts must also read `event.code`.
    const code = event.code || '';
    const key = (event.key || '').toLowerCase();
    /** @param {string} letter */
    const isLetter = (letter) =>
      code === `Key${letter.toUpperCase()}` || key === letter;
    // v0.53: hold W/A/D/X to aim at a body zone; the cursor and the zone
    // buttons follow. Released keys fall back to the torso (see keyup).
    const heldZone = AIM_KEYS[code];
    if (heldZone) {
      event.preventDefault();
      if (!heldAimZones.includes(heldZone)) heldAimZones.push(heldZone);
      setAimZone(heldZone);
      return;
    }
    if (event.key === 'Escape') {
      if (ui.mode !== 'idle' || !itemsEl.hidden || !zonesEl.hidden) {
        clearMode();
        redraw();
      }
      return;
    }
    if (isLetter('e')) {
      event.preventDefault();
      // Holding the key must not confirm its own warning.
      if (event.repeat) return;
      requestEndTurn();
      return;
    }
    if (isLetter('r')) {
      event.preventDefault();
      if (event.repeat) return;
      void doAction({ type: 'reload' });
      return;
    }
    const digitMatch = /^[1-7]$/.test(event.key)
      ? event.key
      : /^(?:Digit|Numpad)([1-7])$/.exec(code)?.[1];
    if (digitMatch) {
      event.preventDefault();
      if (event.repeat) return;
      activateQuickSlot(Number(digitMatch));
      return;
    }
    if (!ui.tactical) return;
    if (isLetter('u') || event.key === 'Backspace') {
      event.preventDefault();
      removeLastPlanned();
      return;
    }
    if (event.key === 'Delete') {
      event.preventDefault();
      clearPlan();
      redraw();
    }
  }
  document.addEventListener('keydown', onBattleKeydown);

  /** @param {KeyboardEvent} event */
  function onBattleKeyup(event) {
    const zone = AIM_KEYS[event.code || ''];
    if (!zone) return;
    const index = heldAimZones.lastIndexOf(zone);
    if (index >= 0) heldAimZones.splice(index, 1);
    setAimZone(heldAimZones.length > 0 ? heldAimZones[heldAimZones.length - 1] : 'torso');
  }

  /** A lost focus must not leave the cursor stuck on a zone. */
  function onBattleBlur() {
    heldAimZones.length = 0;
    setAimZone('torso');
  }

  document.addEventListener('keyup', onBattleKeyup);
  window.addEventListener('blur', onBattleBlur);
  // Preload gathering cursor frames so the first hover does not flicker.
  if (typeof Image !== 'undefined') {
    for (const url of gatherCursorPreloadUrls()) new Image().src = url;
  }

  const worldRes = await getWorld().catch(() => ({ status: 0, data: null }));
  worldLocations = worldRes.data?.locations ?? [];
  renderMute();
  // v0.85: load weapon/ability details before the first battle state arrives,
  // so AP cost badges and quickbar slots do not change width/height on a
  // delayed redraw and resize the height-fitted map.
  await Promise.all([loadWeaponBurst(), loadAbilities()]);
  if (pvpTimerInterval === null) {
    pvpTimerInterval = setInterval(renderPvpTimer, 200);
  }
  connect();
}
