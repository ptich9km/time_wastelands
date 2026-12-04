// Stage 6b: battle screen — WebSocket actions, delta log, animations, sound
// and the full result overlay.

import { t, getLang } from '../i18n.js';
import { audio } from '../audio.js';
import {
  getAbilities,
  getBattle,
  getBattleHighlight,
  getCharacter,
  getInventory,
  getWorld,
  postBattleAbandon,
  postBattleLeave,
  postBattleSkip,
} from '../api.js';
import { hexRender } from '../battle/hex-render.js';
import { battleBackgroundUrl } from '../battle/backgrounds.js';
import { PLAYER_MOVE_MS, mirrorsFacing } from '../battle/player-sprites.js';
import { bossArt, bossClipFromEntry, bossClipPriority } from '../battle/boss-sprites.js';
import { robotArt } from '../battle/robot-sprites.js';
import {
  ARMOR_ANGLE_MULT,
  buildPath,
  getArmorAngle,
  hexDistance,
  hexToPixel,
} from '../battle/hex.js';
import { showBattleResult } from './battle-result.js';

const RECONNECT_DELAY_MS = 2000;
const MAX_RECONNECTS = 5;
const ACTION_TIMEOUT_MS = 10_000;
// Let the last hit / death animation and HP bar transition play before the
// full-screen result overlay covers the map.
const RESULT_DELAY_MS = 900;
const LOG_LIMIT = 20;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const POSITION_ICON = { stand: '🧍', crouch: '🧎', run: '🏃', cover: '🛡️' };
const STANCE_CYCLE = ['stand', 'crouch', 'cover', 'run'];
const ZONES = ['head', 'torso', 'arms', 'legs'];
const EFFECT_KEYS = {
  arm_broken: 'battle.effect.arm_broken',
  leg_broken: 'battle.effect.leg_broken',
  concussion: 'battle.effect.concussion',
  energy_overheat: 'battle.effect.overheat',
  mob_ability_warcry: 'battle.effect.warcry',
};

const SHOOT_AP_KEY = {
  light: 'shootLight',
  medium: 'shootMedium',
  heavy: 'shootHeavy',
  sniper: 'shootSniper',
  melee: 'shootMelee',
  flare: 'shootFlare',
  energy: 'shootEnergy',
};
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
function apCostOf(state, key, fallback) {
  const value = state?.apCosts?.[key];
  return Number.isFinite(value) ? value : fallback;
}

function shootApOf(state, category) {
  const key = SHOOT_AP_KEY[category];
  return apCostOf(state, key, SHOOT_AP_FALLBACK[category] ?? 8);
}

const EFFECT_KIND_KEYS = {
  burn: 'battle.effect.burn',
  poison: 'battle.effect.poison',
  bleed: 'battle.effect.bleed',
  stun: 'battle.effect.stun',
  smoke: 'battle.effect.smoke',
  flash: 'battle.effect.flash',
  blind: 'battle.effect.blind',
  buff: 'battle.effect.buff',
};

function participantName(p) {
  return p.kind === 'player' ? (p.characterName ?? p.id) : t(p.mobNameKey ?? '');
}

function hpClass(hp, hpMax) {
  const ratio = hpMax > 0 ? hp / hpMax : 0;
  if (ratio > 0.5) return 'hp-high';
  if (ratio >= 0.25) return 'hp-mid';
  return 'hp-low';
}

function restartClass(element, className) {
  if (!element) return;
  element.classList.remove(className);
  void element.getBoundingClientRect();
  element.classList.add(className);
  element.addEventListener('animationend', () => element.classList.remove(className), {
    once: true,
  });
}

function renderParticipants(listEl, participants) {
  // Reuse rows across redraws so the CSS width/color transition on the HP bar
  // actually runs instead of being replaced by a brand-new element.
  const existing = new Map(
    [...listEl.querySelectorAll('[data-participant-id]')].map((row) => [row.dataset.participantId, row]),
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

      const effects = document.createElement('span');
      effects.className = 'battle-participant-effects';

      row.append(name, bar, effects);
      listEl.append(row);
    }

    row.className = `battle-participant${p.hp <= 0 ? ' dead' : ''}${
      p.isGolden ? ' golden' : ''
    }`;
    row.querySelector('.battle-participant-pose').textContent = POSITION_ICON[p.position] ?? '';
    row.querySelector('.battle-participant-text').textContent = p.isGolden
      ? `✦ ${participantName(p)}`
      : participantName(p);
    const level = p.level ?? p.mobLevel;
    const levelEl = row.querySelector('.battle-participant-level');
    levelEl.textContent = level ? t('ui.battle.level_short', { level }) : '';
    levelEl.hidden = !level;

    const bar = row.querySelector('.battle-hp-bar');
    bar.className = `hp-bar battle-hp-bar ${hpClass(p.hp, p.hpMax)}`;
    bar.querySelector('.hp-bar-fill').style.width = `${
      p.hpMax > 0 ? Math.round((p.hp / p.hpMax) * 100) : 0
    }%`;
    bar.querySelector('.bar-label').textContent = `${p.hp} / ${p.hpMax}`;

    const effectsEl = row.querySelector('.battle-participant-effects');
    const seen = new Set();
    const badges = [];
    if (p.kind === 'player' && p.disconnectedAt) {
      const offline = document.createElement('span');
      offline.className = 'battle-effect-badge battle-effect-offline';
      offline.textContent = t('ui.battle.participant.offline');
      badges.push(offline);
    }
    if (p.pendingAbility) {
      const intent = document.createElement('span');
      intent.className = 'battle-intent-badge';
      intent.classList.toggle('support', Boolean(p.pendingAbility.harmless));
      intent.textContent = `${p.pendingAbility.harmless ? '✚' : '⚠'} ${t(p.pendingAbility.nameKey)}`;
      intent.title = t('ui.battle.intent', { ability: t(p.pendingAbility.nameKey) });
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
      const ttl = effect.ttlRounds > 0 && effect.ttlRounds < 999
        ? effect.ttlRounds
        : null;
      badge.textContent = t(key);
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

function parseDamage(entries) {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const entry = entries[i];
    if (entry.type !== 'hit' && entry.type !== 'crit') continue;
    const match = entry.text?.match(/(\d+)/);
    if (match) return Number(match[1]);
  }
  return null;
}

// An explosion can damage several participants in one log batch. Matching the
// target name prevents every victim from showing the last victim's number.
function damageForParticipant(participant, entries) {
  const byId = entries.filter(
    (entry) =>
      (entry.type === 'hit' || entry.type === 'crit') &&
      entry.meta?.targetId === participant.id,
  );
  if (byId.length > 0) return parseDamage(byId);
  const name = participantName(participant);
  const own = entries.filter(
    (entry) =>
      (entry.type === 'hit' || entry.type === 'crit') &&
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

function isExplosionEntry(entry) {
  const prefix = t('battle.log.explosion_hit').split('{')[0].trim();
  return prefix.length > 0 && (entry.text ?? '').startsWith(prefix);
}

function isFlareEntry(entry) {
  const prefix = t('battle.log.flare_hit').split('{')[0].trim();
  return prefix.length > 0 && (entry.text ?? '').startsWith(prefix);
}

function targetOfEntry(entry, participants) {
  const text = entry?.text ?? '';
  const named = participants.find(
    (p) => p.kind === 'mob' && participantName(p) && text.includes(participantName(p)),
  );
  if (named) return named;
  if (entry?.actor !== 'player') return participants.find((p) => p.kind === 'player');
  return participants.find((p) => p.kind === 'mob' && p.hp > 0);
}

// Compare the last rendered state with the broadcast one. Only fresh log
// entries and HP/position deltas produce effects, so reconnects stay silent.
export function detectEffects(previous, next) {
  const effects = {
    hits: [],
    misses: [],
    deaths: [],
    heals: [],
    stances: [],
    moves: [],
    playerAttack: null,
    reload: false,
    // v0.7: one champion clip per boss participant, already resolved by
    // priority (death > phase > special > attack).
    bossClips: [],
    // v0.8: the same idea for the animated robot race. Walk is triggered by
    // hex-render from movePath/moveSeq.
    robotClips: [],
  };
  if (!previous) return effects;
  const fresh = next.log.slice(previous.log.length);
  const before = new Map(previous.participants.map((p) => [p.id, p]));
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
      effects.hits.push({
        participant: p,
        crit,
        explosion,
        flare,
        burn: Boolean(burnEntry),
        damage:
          damageForParticipant(p, combatEntries) ??
          (typeof burnEntry?.meta?.damage === 'number' ? burnEntry.meta.damage : null),
      });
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
    if (entry.actor !== 'player') continue;
    if (entry.type !== 'hit' && entry.type !== 'crit' && entry.type !== 'miss') continue;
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
  const oldPlayer = before.get('player') ?? previous.participants.find((p) => p.kind === 'player');
  const player = next.participants.find((p) => p.kind === 'player');
  if (oldPlayer && player && player.weaponCharges > oldPlayer.weaponCharges) {
    effects.reload = true;
  }
  return effects;
}

// Delta log rendering (stage 5d-fix): polling must not reset the scroll
// position. Entries carry no numeric id, so the append point is tracked by the
// number of entries already rendered.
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

function renderLog(logEl, logButton, log, participants, view) {
  const names = new Map((participants ?? []).map((p) => [p.id, participantName(p)]));

  // A shorter log means the view belongs to another battle: start over.
  if (log.length < view.lastLength) {
    logEl.replaceChildren();
    view.lastLength = 0;
    view.dirty = false;
  }
  const fresh = log.slice(view.lastLength);
  if (fresh.length === 0) return;

  // Remember the scroll position before touching the DOM.
  const atBottom =
    logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 30;
  const firstRender = view.lastLength === 0 && logEl.childElementCount === 0;

  const fragment = document.createDocumentFragment();
  for (const entry of fresh) fragment.append(makeLogLine(entry, names));
  logEl.append(fragment);
  view.lastLength = log.length;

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
}

export async function renderBattleMap(container, battleId, options = {}) {
  const el = document.createElement('div');
  el.className = 'battle-screen';
  const buttons = [
    ['move', 'move'],
    ['shoot', 'shoot'],
    ['throw', 'throw'],
    ['flare', 'flare'],
    ['aim', 'aim'],
    ['stance', 'stance'],
    ['reload', 'reload'],
    ['item', 'item'],
    ['weapon', 'weapon'],
    ['ability', 'ability'],
    ['flee', 'flee'],
    ['end_turn', 'end_turn'],
  ];
  el.innerHTML = `
    <div class="battle-head">
      <h2 data-i18n="ui.battle.map.title">${t('ui.battle.map.title')}</h2>
      <p class="battle-round"></p>
      <p class="battle-turn"></p>
      <p class="battle-banner" hidden></p>
      <span class="battle-ws-status offline">
        <span class="battle-ws-dot"></span>
        <span class="battle-ws-label">${t('ui.battle.ws.offline')}</span>
      </span>
      <button class="battle-mute-btn" type="button">🔊</button>
      <button class="btn btn-secondary battle-skip-btn" hidden>${t('ui.battle.button.skip')}</button>
      <button class="btn btn-secondary battle-abandon-btn">${t('ui.battle.button.abandon')}</button>
    </div>
    <div class="battle-layout">
      <div class="battle-map-wrap panel"></div>
      <div class="battle-side">
        <div class="panel">
          <p class="battle-side-title">${t('ui.battle.participants')}</p>
          <div class="battle-participants"></div>
        </div>
        <div class="panel">
          <p class="battle-side-title">${t('ui.battle.log')}</p>
          <div class="battle-log-wrap">
            <div class="battle-log"></div>
            <button class="battle-log-new" hidden>${t('ui.battle.log.new_messages')}</button>
          </div>
        </div>
      </div>
    </div>
    <div class="battle-actions panel">
      <div class="battle-actions-status">
        <span class="battle-ap"></span>
        <span class="battle-position"></span>
        <span class="battle-weapon"></span>
        <span class="battle-psi"></span>
      </div>
      <div class="battle-buttons">
        ${buttons
          .map(
            ([key, action]) =>
              `<button class="btn btn-secondary battle-btn" data-action="${action}" disabled>${t(
                `ui.battle.button.${key}`,
              )}</button>`,
          )
          .join('')}
      </div>
      <p class="battle-hint"></p>
      <div class="battle-zones" hidden>
        <p class="battle-angle-preview"></p>
        <p class="battle-burst-preview" hidden></p>
        <p class="battle-dodge-preview" hidden></p>
        ${ZONES.map(
          (zone) =>
            `<button class="btn btn-secondary battle-zone-btn" data-zone="${zone}">${t(
              `ui.battle.zone.${zone}`,
            )}</button>`,
        ).join('')}
        <button class="btn battle-zone-cancel" data-zone="cancel">${t('ui.battle.button.close')}</button>
      </div>
      <div class="battle-items" hidden></div>
      <p class="battle-error" hidden></p>
    </div>
    <div class="battle-modal" hidden>
      <div class="battle-modal-box panel">
        <h3 class="battle-modal-title">${t('ui.battle.abandon.confirm_title')}</h3>
        <p class="battle-modal-text">${t('ui.battle.abandon.confirm_text')}</p>
        <div class="battle-modal-actions">
          <button class="btn btn-secondary battle-abandon-no">${t('ui.battle.abandon.confirm_no')}</button>
          <button class="btn btn-danger battle-abandon-yes">${t('ui.battle.abandon.confirm_yes')}</button>
        </div>
      </div>
    </div>
  `;
  container.replaceChildren(el);

  // v0.5-fix: keep the action panel under the map, not below the growing
  // participant/log column. The side column can scroll without moving it.
  const layoutEl = /** @type {HTMLElement} */ (el.querySelector('.battle-layout'));
  const actionsPanel = /** @type {HTMLElement} */ (el.querySelector('.battle-actions'));
  const battleMain = document.createElement('div');
  battleMain.className = 'battle-main';
  battleMain.append(
    /** @type {HTMLElement} */ (el.querySelector('.battle-map-wrap')),
    actionsPanel,
  );
  layoutEl.prepend(battleMain);

  const roundEl = /** @type {HTMLElement} */ (el.querySelector('.battle-round'));
  const turnEl = /** @type {HTMLElement} */ (el.querySelector('.battle-turn'));
  const bannerEl = /** @type {HTMLElement} */ (el.querySelector('.battle-banner'));
  const mapWrap = /** @type {HTMLElement} */ (el.querySelector('.battle-map-wrap'));
  const participantsEl = /** @type {HTMLElement} */ (el.querySelector('.battle-participants'));
  const logEl = /** @type {HTMLElement} */ (el.querySelector('.battle-log'));
  const apEl = /** @type {HTMLElement} */ (el.querySelector('.battle-ap'));
  const positionEl = /** @type {HTMLElement} */ (el.querySelector('.battle-position'));
  const weaponEl = /** @type {HTMLElement} */ (el.querySelector('.battle-weapon'));
  const psiEl = /** @type {HTMLElement} */ (el.querySelector('.battle-psi'));
  const hintEl = /** @type {HTMLElement} */ (el.querySelector('.battle-hint'));
  const errorEl = /** @type {HTMLElement} */ (el.querySelector('.battle-error'));
  const zonesEl = /** @type {HTMLElement} */ (el.querySelector('.battle-zones'));
  const anglePreviewEl = /** @type {HTMLElement} */ (el.querySelector('.battle-angle-preview'));
  const burstPreviewEl = /** @type {HTMLElement} */ (el.querySelector('.battle-burst-preview'));
  const dodgePreviewEl = /** @type {HTMLElement} */ (el.querySelector('.battle-dodge-preview'));
  const itemsEl = /** @type {HTMLElement} */ (el.querySelector('.battle-items'));
  const buttonsEl = /** @type {HTMLElement} */ (el.querySelector('.battle-buttons'));
  const logButton = /** @type {HTMLElement} */ (el.querySelector('.battle-log-new'));
  const abandonBtn = /** @type {HTMLElement} */ (el.querySelector('.battle-abandon-btn'));
  const skipBtn = /** @type {HTMLElement} */ (el.querySelector('.battle-skip-btn'));
  const modalEl = /** @type {HTMLElement} */ (el.querySelector('.battle-modal'));
  const abandonYes = /** @type {HTMLElement} */ (el.querySelector('.battle-abandon-yes'));
  const abandonNo = /** @type {HTMLElement} */ (el.querySelector('.battle-abandon-no'));
  const statusEl = /** @type {HTMLElement} */ (el.querySelector('.battle-ws-status'));
  const statusLabelEl = /** @type {HTMLElement} */ (el.querySelector('.battle-ws-label'));
  const muteBtn = /** @type {HTMLElement} */ (el.querySelector('.battle-mute-btn'));

  const ui = {
    state: null,
    mapView: null,
    mode: 'idle', // 'idle' | 'move' | 'shoot'
    selected: null,
    reachable: null,
    los: null,
    pendingTarget: null,
    throwItem: null,
    throwTarget: null,
    abilityId: null,
    busy: false,
    rewards: null,
    logView: { lastLength: 0, dirty: false },
  };
  let worldLocations = [];
  let abilityData = { abilities: [], available: false, cooldowns: {} };
  let socket = null;
  let keepalive = null;
  let reconnectTimer = null;
  let reconnectAttempts = 0;
  let pendingAction = null;
  let resultHandle = null;
  let resultShown = false;
  let resultTimer = null;
  // v0.2-A4: weaponId → { burst, category }, used by the zone-preview hint and
  // to pick the shoot vs melee player animation.
  const weaponBurst = new Map();

  function setConnectionState(kind, key = `ui.battle.ws.${kind}`) {
    statusEl.className = `battle-ws-status ${kind}`;
    statusLabelEl.textContent = t(key);
  }

  function renderMute() {
    const muted = audio.isMuted();
    muteBtn.textContent = muted ? '🔇' : '🔊';
    const title = t(muted ? 'ui.battle.mute.off' : 'ui.battle.mute.on');
    muteBtn.title = title;
    muteBtn.setAttribute('aria-label', title);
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
    resolvePending({ ok: false, error: 'offline' });
    resultHandle?.destroy();
    resultHandle = null;
    ui.mapView?.destroy();
    ui.mapView = null;
  }

  function playerOf(state) {
    const mine = options.characterId
      ? state.participants.find(
          (p) => p.kind === 'player' && p.refId === String(options.characterId),
        )
      : null;
    return mine ?? state.participants.find((p) => p.kind === 'player');
  }

  function sideOfParticipant(participant) {
    return participant.side ?? (participant.kind === 'player' ? 'player' : 'enemy');
  }

  function flashHeal(participantId) {
    const row = /** @type {HTMLElement[]} */ ([
      ...participantsEl.querySelectorAll('[data-participant-id]'),
    ]).find((node) => node.dataset.participantId === participantId);
    restartClass(row?.querySelector('.battle-hp-bar'), 'hp-heal-flash');
  }

  function flashPose(participantId) {
    const row = /** @type {HTMLElement[]} */ ([
      ...participantsEl.querySelectorAll('[data-participant-id]'),
    ]).find((node) => node.dataset.participantId === participantId);
    restartClass(row?.querySelector('.battle-participant-pose'), 'anim-stance-pulse');
  }

  function clearMode() {
    ui.mode = 'idle';
    ui.reachable = null;
    ui.los = null;
    ui.pendingTarget = null;
    ui.throwItem = null;
    ui.throwTarget = null;
    ui.abilityId = null;
    ui.mapView?.setAreaPreview?.(null);
    zonesEl.hidden = true;
    itemsEl.hidden = true;
  }

  function showError(error) {
    const key = `battle.error.${error || 'invalid_action'}`;
    errorEl.textContent = t(key);
    errorEl.hidden = false;
  }

  function clearError() {
    errorEl.hidden = true;
    errorEl.textContent = '';
  }

  function redraw() {
    const state = ui.state;
    if (!state) return;
    const player = playerOf(state);
    const active =
      state.status === 'active' &&
      Boolean(player) &&
      state.currentActorId === player.id;

    roundEl.textContent = t('ui.battle.round', { n: state.round });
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
            ? 'battle.log.flee_success'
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
      apEl.textContent = t('ui.battle.ap', { cur: player.ap, max: player.apMax });
      positionEl.textContent = t(`ui.battle.position.${player.position}`);
      const hasWeapon = player.equipment.weaponId !== null;
      const held = player.equipment.weaponId
        ? weaponBurst.get(player.equipment.weaponId)
        : null;
      const parts = [];
      if (hasWeapon) {
        parts.push(held?.nameKey ? t(held.nameKey) : player.equipment.weaponId);
      }
      if (hasWeapon && player.weaponCharges !== undefined) {
        parts.push(
          player.ammoReserve !== undefined
            ? t('ui.battle.weapon_charges_reserve', {
                n: player.weaponCharges,
                reserve: player.ammoReserve,
              })
            : t('ui.battle.weapon_charges', { n: player.weaponCharges }),
        );
      }
      if (hasWeapon && player.weaponCondition) {
        const pct = Math.round(
          (player.weaponCondition.current / Math.max(1, player.weaponCondition.base)) * 100,
        );
        parts.push(t('ui.battle.weapon_condition', { pct }));
      }
      weaponEl.textContent = parts.join(' • ');
      psiEl.textContent = abilityData.available && (player.psiMax ?? 0) > 0
        ? t('ui.battle.psi', { cur: player.psi ?? 0, max: player.psiMax })
        : '';
    }

    hintEl.textContent =
      ui.mode === 'move'
        ? t('ui.battle.mode.move')
        : ui.mode === 'shoot'
          ? t('ui.battle.mode.shoot')
          : ui.mode === 'throw'
            ? t('ui.battle.mode.throw')
            : ui.mode === 'flare'
              ? t('ui.battle.mode.flare')
              : ui.mode === 'ability'
                ? t('ui.battle.mode.ability')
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
      const burst = player ? (weaponBurst.get(player.equipment.weaponId)?.burst ?? 1) : 1;
      const showBurst = Boolean(pendingTarget) && burst > 1;
      burstPreviewEl.hidden = !showBurst;
      burstPreviewEl.textContent = showBurst ? t('ui.battle.burst.preview', { burst }) : '';
    }

    // Button availability (server still validates everything).
    const hasWeapon = player && player.equipment.weaponId !== null;
    const hasMagazine = hasWeapon && player.weaponCharges !== undefined;
    const weaponInfo = player?.equipment?.weaponId
      ? weaponBurst.get(player.equipment.weaponId)
      : null;
    const availability = {
      move: active && player.ap > 0,
      shoot:
        active &&
        hasWeapon &&
        weaponInfo?.category !== 'flare' &&
        (!hasMagazine || player.weaponCharges > 0) &&
        player.ap >= (weaponInfo ? shootApOf(state, weaponInfo.category) : 8),
      // Throw AP is item-specific (throwable.apCost), so the toolbar only
      // checks that any AP remains; the server validates the exact cost.
      throw: active && player.ap > 0,
      flare:
        active &&
        hasWeapon &&
        weaponInfo?.category === 'flare' &&
        (!hasMagazine || player.weaponCharges > 0) &&
        player.ap >= apCostOf(state, 'shootFlare', 6),
      aim: active && player.ap >= apCostOf(state, 'aim', 5),
      stance: active,
      reload:
        active &&
        hasMagazine &&
        (player.ammoReserve === undefined || player.ammoReserve > 0),
      item: active && player.ap >= apCostOf(state, 'useItem', 8),
      weapon: active && player.ap >= apCostOf(state, 'switchWeapon', 4),
      ability:
        active &&
        abilityData.available &&
        abilityData.abilities.some(
          (ability) =>
            player.ap >= ability.costAp &&
            (player.psi ?? 0) >= ability.costPsi &&
            (player.abilityCooldowns?.[ability.id] ?? 0) === 0,
        ),
      flee: active && player.position === 'run',
      end_turn: active,
    };
    const playerArmBroken =
      player?.effects?.some((effect) => effect.id === 'arm_broken') ?? false;
    for (const btn of /** @type {NodeListOf<HTMLButtonElement>} */ (
      buttonsEl.querySelectorAll('.battle-btn')
    )) {
      btn.disabled = !availability[btn.dataset.action];
      btn.classList.toggle('active', btn.dataset.action === ui.mode);
      if (btn.dataset.action === 'shoot' && playerArmBroken) {
        btn.title = t('battle.error.arm_broken');
      } else if (btn.dataset.action === 'flare') {
        btn.title = t('ui.battle.button.flare_hint');
      } else {
        btn.removeAttribute('title');
      }
    }

    const highlight = {
      selected: ui.selected,
      reachable: ui.reachable ?? undefined,
      los: ui.los ?? undefined,
    };
    const location = worldLocations.find(
      (entry) => entry.id === state.context?.locationId,
    );
    const backgroundUrl = battleBackgroundUrl(
      state.context?.locationId,
      state.context?.dungeonId,
    ) ?? undefined;
    if (ui.mapView) {
      ui.mapView.update({
        map: state.map,
        participants: state.participants,
        areas: state.areas ?? [],
        highlight,
        currentActorId: state.currentActorId,
        location,
        backgroundUrl,
        seed: state.id,
      });
    } else {
      ui.mapView = hexRender(mapWrap, {
        map: state.map,
        participants: state.participants,
        areas: state.areas ?? [],
        highlight,
        currentActorId: state.currentActorId,
        location,
        backgroundUrl,
        seed: state.id,
        onHexClick: handleHexClick,
        onHexHover: () => {
          // Hover outline is handled inside hexRender (no full redraw).
        },
      });
    }
    renderParticipants(participantsEl, state.participants);
    renderLog(logEl, logButton, state.log, state.participants, ui.logView);
    // A finished battle (victory/defeat/fled) still needs a way back to the
    // location: the abandon endpoint only applies to active battles. Use an
    // existing i18n key so the button works on a server started before the fix.
    abandonBtn.hidden = false;
    const mine = playerOf(ui.state);
    abandonBtn.textContent = t(
      mine && mine.id !== 'player' ? 'ui.battle.button.leave' : 'ui.battle.button.abandon',
    );
    const current = state.participants.find((p) => p.id === state.currentActorId);
    skipBtn.hidden = !(
      state.status === 'active' &&
      mine?.id === 'player' &&
      current?.kind === 'player' &&
      current.id !== 'player' &&
      Boolean(current.disconnectedAt)
    );
  }

  function applyState(state) {
    const previousStatus = ui.state?.status;
    ui.state = state;
    if (ui.pendingTarget) {
      const target = state.participants.find(
        (p) => p.id === ui.pendingTarget && p.hp > 0,
      );
      if (!target) zonesEl.hidden = true;
    }
    redraw();
    if (state.status !== 'active' && previousStatus === 'active') clearMode();
  }

  function attackClip(target) {
    const player = playerOf(ui.state);
    if (!player) return;
    const weaponId = player.equipment?.weaponId;
    const info = weaponId ? weaponBurst.get(weaponId) : null;
    const melee = info?.category === 'melee';
    const clip = melee ? 'melee' : player.position === 'crouch' ? 'shootCrouch' : 'shoot';
    const from = hexToPixel(player.hex, 1);
    const to = hexToPixel(target.hex, 1);
    const facing = to.x < from.x ? -1 : 1;
    ui.mapView?.playPlayerClip(clip, facing);
  }

  function playEffects(effects) {
    for (const trigger of effects.bossClips) {
      ui.mapView?.playBossClip(trigger.id, trigger.clip);
    }
    for (const trigger of effects.robotClips) {
      ui.mapView?.playRobotClip(trigger.id, trigger.clip);
    }
    for (const moved of effects.moves) {
      ui.mapView?.playPlayerClip('walk', mirrorsFacing(moved.facing) ? -1 : 1);
    }
    if (effects.playerAttack) attackClip(effects.playerAttack);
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
      ui.mapView?.animateHex(hit.participant.hex, hitClass);
      if (hit.damage !== null) {
        ui.mapView?.floatingLabel(hit.participant.hex, String(hit.damage), 'damage-number');
      }
      if (hit.crit) {
        ui.mapView?.floatingLabel(hit.participant.hex, t('ui.battle.label.crit'), 'crit-label');
        audio.playCrit();
      } else {
        audio.playHit();
      }
    }
    for (const target of effects.misses) {
      ui.mapView?.animateHex(target.hex, 'anim-miss');
      ui.mapView?.floatingLabel(target.hex, t('ui.battle.label.miss'), 'miss-label');
      audio.playMiss();
    }
    for (const dead of effects.deaths) {
      ui.mapView?.animateHex(dead.hex, 'anim-death');
      audio.playDeath();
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
    if (effects.reload) audio.playReload();
  }

  function handleStateMessage(state, animate = true) {
    const effects = animate ? detectEffects(ui.state, state) : null;
    applyState(state);
    if (effects) playEffects(effects);
  }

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
      const location = world?.data?.locations?.find((loc) => loc.id === char.location_id);
      cityName = location?.nameKey ? t(location.nameKey) : char.location_id;
    }
    if (inventory?.data?.items) {
      items = inventory.data.items.map((row) => row.item).filter(Boolean);
    }

    const dungeonBattle = state.context?.dungeonRunId !== undefined;
    const missionBattle = state.context?.missionRunId !== undefined;
    resultHandle = showBattleResult(el, {
      result: state.status,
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
      socket.send(JSON.stringify({ type: 'action', action, lang: getLang() }));
    });
  }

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
    if (socket && [WebSocket.OPEN, WebSocket.CONNECTING].includes(socket.readyState)) return;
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

  async function doAction(action, options = {}) {
    clearError();
    if (!ui.state || ui.state.status !== 'active') return false;
    // The enemy turn is resolved on the server before the update is broadcast;
    // this hint is visible only during that short round trip.
    if (action.type === 'endTurn') {
      hintEl.textContent = t('ui.battle.enemy_turn');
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
            weaponBurst.get(player.equipment?.weaponId)?.category,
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
      if (hadMode || !result.state) redraw();
      return true;
    }
    showError(result.error ?? 'invalid_action');
    redraw();
    return false;
  }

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

  function findMobAt(hex) {
    const me = ui.state ? playerOf(ui.state) : null;
    return ui.state?.participants.find((p) => {
      if (p.hp <= 0 || p.hex.q !== hex.q || p.hex.r !== hex.r) return false;
      if (p.kind === 'mob') return true;
      return Boolean(me && p.kind === 'player' && sideOfParticipant(p) !== sideOfParticipant(me));
    });
  }

  function findCrateAt(hex) {
    return (ui.state?.crates ?? []).find(
      (crate) =>
        !crate.opened && crate.hex.q === hex.q && crate.hex.r === hex.r,
    );
  }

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
    const category = weaponBurst.get(player.equipment.weaponId)?.category;
    if (category === 'flare') {
      // A flare gun has no normal shot action. Clicking a target with it in
      // hand fires the flare at that hex instead of showing a dead-end error.
      void doAction({ type: 'fireFlare', to: hex });
      return;
    }
    if (player.ap < shootApOf(ui.state, category)) {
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
      clearMode();
      for (const step of path) {
        const ok = await doAction({ type: 'move', to: step });
        if (!ok) break;
        // Let the token tween and walk clip finish before the next step.
        await sleep(PLAYER_MOVE_MS);
      }
      ui.mapView?.resetPlayerClip();
    } finally {
      ui.busy = false;
      redraw();
    }
  }

  function handleHexClick(hex) {
    if (!ui.state || ui.busy) return;
    ui.selected = hex;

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

    if (ui.mode === 'ability' && ui.abilityId) {
      const target = findMobAt(hex);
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
      if (target) {
        ui.pendingTarget = target.id;
        zonesEl.hidden = false;
        itemsEl.hidden = true;
      }
      redraw();
      return;
    }
    redraw();
  }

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

  function showThrowConfirm(hex) {
    const item = ui.throwItem;
    if (!item) return;
    itemsEl.replaceChildren();
    const title = document.createElement('p');
    title.className = 'battle-side-title';
    title.textContent = t('ui.battle.items.throw_confirm_title', {
      item: t(item.nameKey ?? item.itemId),
    });
    const coords = document.createElement('p');
    coords.className = 'location-meta';
    coords.textContent = t('ui.battle.items.throw_confirm_hex', {
      q: hex.q,
      r: hex.r,
    });
    const confirm = document.createElement('button');
    confirm.className = 'btn btn-secondary battle-item-btn';
    confirm.textContent = t('ui.battle.items.throw_confirm');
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
    const player = playerOf(ui.state);
    if (!player) return;
    const { status, data } = await getInventory();
    if (status !== 200 || !data) {
      showError('unknown_item');
      return;
    }
    const throwables = data.items.filter(
      (row) => row.item?.type === 'throwable' && row.qty > 0,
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
      btn.addEventListener('click', () => {
        itemsEl.hidden = true;
        ui.throwItem = {
          itemId: row.itemId,
          inventoryId: row.inventoryId,
          nameKey: row.item.nameKey,
          radius: row.item.effect?.radius ?? 1,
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
    const player = playerOf(ui.state);
    if (!player) return;
    const { status, data } = await getInventory();
    if (status !== 200 || !data) {
      showError('unknown_item');
      return;
    }
    const usable = data.items.filter(
      (row) =>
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

  function openAbilities() {
    clearError();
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
    for (const ability of abilityData.abilities) {
      const cooldown = player.abilityCooldowns?.[ability.id] ?? 0;
      const btn = document.createElement('button');
      btn.className = 'btn btn-secondary battle-item-btn battle-ability-btn';
      btn.textContent = `${ability.icon} ${t(ability.nameKey)} · ${t('ui.battle.abilities.cost', {
        ap: ability.costAp,
        psi: ability.costPsi,
      })}`;
      if (cooldown > 0) {
        btn.textContent += ` · ${t('ui.battle.abilities.cooldown', { n: cooldown })}`;
      }
      btn.title = t(ability.descriptionKey);
      btn.disabled =
        cooldown > 0 ||
        player.ap < ability.costAp ||
        (player.psi ?? 0) < ability.costPsi;
      btn.addEventListener('click', () => {
        if (ability.targeting === 'self') {
          itemsEl.hidden = true;
          void doAction({ type: 'useAbility', abilityId: ability.id });
          return;
        }
        ui.abilityId = ability.id;
        ui.mode = 'ability';
        itemsEl.hidden = true;
        redraw();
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
    const player = playerOf(ui.state);
    if (!player) return;
    const { status, data } = await getInventory();
    if (status !== 200 || !data) {
      showError('unknown_item');
      return;
    }
    const weapons = data.items.filter(
      (row) =>
        row.item?.type === 'weapon' &&
        row.inventoryId !== player.equipment.weaponInventoryId,
    );
    itemsEl.replaceChildren();
    const title = document.createElement('p');
    title.className = 'battle-side-title';
    title.textContent = t('ui.battle.weapons.title');
    itemsEl.append(title);
    const currentInfo = player.equipment.weaponId
      ? weaponBurst.get(player.equipment.weaponId)
      : null;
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

  function leaveBattle(locationId) {
    disconnect();
    clearMode();
    options.onAbandoned?.(locationId);
  }

  // v0.2-C2b: the dungeon screen refetches the run itself, so only the transport
  // and the map view are torn down here. The context tells the router which room
  // was just resolved (a victory marks it as cleared).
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
    const actor = ui.state.participants.find((p) => p.id === ui.state.currentActorId);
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

  abandonBtn.addEventListener('click', () => {
    if (!ui.state) return;
    // Already resolved: nothing to abandon, just close the battle screen.
    if (ui.state.status !== 'active') {
      leaveBattle(ui.state.context?.locationId);
      return;
    }
    modalEl.hidden = false;
  });
  abandonNo.addEventListener('click', () => {
    modalEl.hidden = true;
  });
  abandonYes.addEventListener('click', async () => {
    modalEl.hidden = true;
    if (ui.busy) return;
    ui.busy = true;
    clearError();
    const mine = playerOf(ui.state);
    if (mine && mine.id !== 'player') {
      const { status, data } = await postBattleLeave(battleId, getLang());
      ui.busy = false;
      if (status === 200 && data?.state) {
        leaveBattle(data.state.context?.locationId ?? ui.state?.context?.locationId);
        return;
      }
      showError(data?.error ?? 'battle_finished');
      return;
    }
    const { status, data } = await postBattleAbandon(battleId, getLang());
    ui.busy = false;
    if (status === 200 && data?.state) {
      // Stage 6b: abandoning shows the fled result; the return button exits.
      handleStateMessage(data.state, false);
      showFullResult(data.state, data.rewards);
      return;
    }
    showError(data?.error ?? 'battle_finished');
  });
  logButton.addEventListener('click', () => {
    logEl.scrollTop = logEl.scrollHeight;
    ui.logView.dirty = false;
    logButton.hidden = true;
  });
  muteBtn.addEventListener('click', () => {
    audio.toggleMuted();
    renderMute();
  });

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
        doAction({ type: 'setStance', stance: nextStance(player.position) });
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
      case 'flee':
        doAction({ type: 'flee' });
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
      zonesEl.hidden = true;
      ui.pendingTarget = null;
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
    for (const row of data.items) {
      if (row.item?.type !== 'weapon') continue;
      weaponBurst.set(row.item.id, {
        burst: row.item.burst ?? 1,
        category: row.item.weaponCategory,
        nameKey: row.item.nameKey,
      });
    }
    redraw();
  }

  async function loadAbilities() {
    const { status, data } = await getAbilities().catch(() => ({ status: 0, data: null }));
    if (status !== 200 || !data) return;
    abilityData = data;
    redraw();
  }

  const worldRes = await getWorld().catch(() => ({ status: 0, data: null }));
  worldLocations = worldRes.data?.locations ?? [];
  renderMute();
  loadWeaponBurst();
  loadAbilities();
  connect();
}
