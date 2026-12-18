// v0.2-B2b: profession choice/change modal — cards with effect lists.
// The first choice is free; changing an existing profession costs tags.

import { getProfession, chooseProfession, changeProfession } from '../api.js';
import { t } from '../i18n.js';
import { professionIconElement } from '../profession-icons.js';

// Effect type -> i18n key plus how the raw JSON value turns into a number.
// multipliers are "1.2 = +20%", fractions are "0.1 = 10%", flat values pass through.
/** @type {Record<string, { key: string, kind: string }>} */
const EFFECTS = {
  travel_speed_mult: { key: 'travel_speed', kind: 'mult' },
  encounter_reduction: { key: 'encounter', kind: 'fraction' },
  hit_bonus_flat: { key: 'hit', kind: 'flat' },
  repair_discount: { key: 'repair', kind: 'fraction' },
  armor_bonus_flat: { key: 'armor', kind: 'flat' },
  ap_flat: { key: 'ap', kind: 'flat' },
  sell_price_mult: { key: 'sell', kind: 'mult' },
  buy_price_mult: { key: 'buy', kind: 'mult' },
  max_hp_flat: { key: 'hp', kind: 'flat' },
  heal_mult: { key: 'heal', kind: 'mult' },
  damage_mult: { key: 'damage', kind: 'mult' },
  loot_bonus_mult: { key: 'loot', kind: 'mult' },
  carry_capacity_mult: { key: 'carry', kind: 'mult' },
  psi_max_flat: { key: 'psi_per_level', kind: 'plus' },
  psi_damage_mult: { key: 'psi_damage', kind: 'mult' },
  dodge_bonus_flat: { key: 'dodge', kind: 'flat' },
};

/**
 * @typedef {object} ProfessionEffect
 * @property {string} type
 * @property {number} value
 */

/**
 * @typedef {object} ProfessionAbility
 * @property {string} id
 * @property {string} nameKey
 * @property {string} descriptionKey
 * @property {string} [icon]
 * @property {string} [iconImage]
 * @property {number} [costAp]
 * @property {number} [costPsi]
 * @property {number} [cooldownRounds]
 */

/**
 * @typedef {object} ProfessionRow
 * @property {string} professionId
 * @property {string} nameKey
 * @property {string} descriptionKey
 * @property {number} [minLevel]
 * @property {ProfessionEffect[]} [effects]
 * @property {ProfessionAbility | null} [ability]
 */

/** Fallback when an older API reply or a test fixture omits `ability`. */
/** @type {Record<string, string>} */
const PROFESSION_ABILITY_IDS = {
  stalker: 'sneak',
  engineer: 'trench',
  trader: 'double_medkit',
  medic: 'restore',
  mercenary: 'one_shot_one_death',
  scavenger: 'run',
  psionik: 'pyrokinesis',
};

/**
 * @param {ProfessionRow} profession
 * @returns {ProfessionAbility | null}
 */
function professionAbility(profession) {
  if (profession.ability) return profession.ability;
  const id = PROFESSION_ABILITY_IDS[profession.professionId];
  if (!id) return null;
  return {
    id,
    nameKey: `ability.${id}.name`,
    descriptionKey: `ability.${id}.desc`,
    iconImage: `/assets/icons/abilities/${id}.png`,
  };
}

/**
 * @param {ProfessionAbility} ability
 * @returns {string}
 */
function abilityTooltipText(ability) {
  const name = t(ability.nameKey);
  const desc = t(ability.descriptionKey);
  const meta = [];
  if ((ability.costAp ?? 0) > 0 || (ability.costPsi ?? 0) > 0) {
    meta.push(
      t('ui.battle.abilities.cost', {
        ap: ability.costAp ?? 0,
        psi: ability.costPsi ?? 0,
      }),
    );
  }
  const cooldown = ability.cooldownRounds ?? 0;
  if (cooldown > 0) {
    meta.push(t('ui.battle.abilities.cooldown', { n: cooldown }));
  }
  return [name, desc, meta.join(' · ')].filter(Boolean).join('\n');
}

/**
 * @param {ProfessionEffect} effect
 * @returns {string | null}
 */
function effectText(effect) {
  const meta = EFFECTS[effect.type];
  if (!meta) return null;
  const raw = Number(effect.value);
  if (!Number.isFinite(raw)) return null;
  let value;
  if (meta.kind === 'mult') {
    const percent = Math.round((raw - 1) * 100);
    value = `${percent >= 0 ? '+' : ''}${percent}%`;
  } else if (meta.kind === 'fraction') {
    const percent = Math.round(raw * 100);
    value = `${percent >= 0 ? '+' : ''}${percent}%`;
  } else {
    const flat = Math.round(raw);
    value = `${flat >= 0 ? '+' : ''}${flat}`;
  }
  return t(`ui.profession.effect.${meta.key}`, { value });
}

/**
 * @param {ProfessionRow} profession
 * @param {(professionId: string) => void} onChoose
 * @param {string | null} currentId
 * @param {number} playerLevel
 * @returns {HTMLElement}
 */
function buildCard(profession, onChoose, currentId, playerLevel) {
  const card = document.createElement('div');
  const isCurrent = Boolean(currentId) && profession.professionId === currentId;
  const minLevel = profession.minLevel ?? 1;
  const locked = playerLevel < minLevel;
  card.className = `profession-card${isCurrent ? ' current' : ''}${
    locked ? ' locked' : ''
  }`;

  const head = document.createElement('div');
  head.className = 'profession-card-head';
  const icon = professionIconElement(profession.professionId, 'profession-card-icon');
  const name = document.createElement('span');
  name.className = 'profession-card-name';
  name.textContent = t(profession.nameKey);
  head.append(icon, name);
  const ability = professionAbility(profession);
  if (ability) {
    const abilityBox = document.createElement('span');
    abilityBox.className = 'profession-card-ability';
    abilityBox.dataset.abilityId = ability.id;
    const tip = abilityTooltipText(ability);
    abilityBox.dataset.tooltip = tip;
    abilityBox.title = tip;
    abilityBox.setAttribute('aria-label', t(ability.nameKey));
    const img = document.createElement('img');
    img.className = 'profession-card-ability-icon';
    img.src = ability.iconImage ?? `/assets/icons/abilities/${ability.id}.png`;
    img.alt = '';
    img.draggable = false;
    abilityBox.append(img);
    head.append(abilityBox);
  }

  const desc = document.createElement('p');
  desc.className = 'profession-card-desc';
  desc.textContent = t(profession.descriptionKey);

  const lockNote = document.createElement('p');
  lockNote.className = 'profession-card-lock';
  lockNote.textContent = locked
    ? t('ui.profession.unlock_level', { level: minLevel })
    : '';
  lockNote.hidden = !locked;

  const effects = document.createElement('div');
  effects.className = 'profession-effects';
  for (const effect of profession.effects ?? []) {
    const text = effectText(effect);
    if (!text) continue;
    const row = document.createElement('div');
    row.className = 'profession-effect';
    row.textContent = text;
    effects.append(row);
  }

  const chooseBtn = document.createElement('button');
  chooseBtn.className = `btn profession-choose-btn${isCurrent ? ' is-current' : ''}`;
  chooseBtn.dataset.locked = locked ? '1' : '0';
  chooseBtn.textContent = isCurrent
    ? t('ui.profession.current_card')
    : locked
      ? t('ui.profession.level_locked', { level: minLevel })
      : currentId
        ? t('ui.profession.change_confirm')
        : t('ui.profession.choose_confirm');
  chooseBtn.disabled = isCurrent || locked;
  if (!isCurrent && !locked) {
    chooseBtn.addEventListener('click', () => onChoose(profession.professionId));
  }

  card.append(head, desc, lockNote, effects, chooseBtn);
  return card;
}

/**
 * Opens the profession modal over the location screen. A null current value
 * means the first free choice; otherwise the cards offer a paid change.
 * options: { current: string | null, onChosen(character) }
 */
/**
 * @typedef {object} ProfessionModalOptions
 * @property {string | null} [current]
 * @property {number} [level]
 * @property {(character: any) => void} [onChosen]
 */

/**
 * @param {ProfessionModalOptions} [options]
 */
export function openProfessionModal(options = {}) {
  let currentId = options.current ?? null;

  const overlay = document.createElement('div');
  overlay.className = 'profession-overlay';

  const dialog = document.createElement('div');
  dialog.className = 'profession-screen';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');

  const header = document.createElement('div');
  header.className = 'profession-header';
  const heading = document.createElement('div');
  const title = document.createElement('h2');
  title.className = 'profession-title';
  const warning = document.createElement('p');
  warning.className = 'profession-warning';
  heading.append(title, warning);

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'btn btn-secondary profession-cancel-btn';
  cancelBtn.textContent = t('ui.profession.cancel');
  header.append(heading, cancelBtn);

  const errorEl = document.createElement('p');
  errorEl.className = 'inline-error profession-error';

  const grid = document.createElement('div');
  grid.className = 'profession-grid';

  dialog.append(header, errorEl, grid);
  overlay.append(dialog);
  document.body.append(overlay);

  let busy = false;
  let closed = false;

  function close() {
    if (closed) return;
    closed = true;
    overlay.remove();
    document.removeEventListener('keydown', onKeyDown);
  }

  /** @param {KeyboardEvent} event */
  function onKeyDown(event) {
    if (event.key === 'Escape' && !busy) close();
  }
  document.addEventListener('keydown', onKeyDown);

  /** @param {boolean} value */
  function setBusy(value) {
    busy = value;
    for (const btn of /** @type {NodeListOf<HTMLButtonElement>} */ (
      grid.querySelectorAll('.profession-choose-btn')
    )) {
      btn.disabled =
        value ||
        btn.classList.contains('is-current') ||
        btn.dataset.locked === '1';
    }
    cancelBtn.disabled = value;
  }

  const ERROR_CODES = new Set([
    'already_chosen',
    'not_found',
    'not_chosen',
    'same_profession',
    'not_enough_money',
    'not_in_city',
    'active_battle',
    'active_dungeon_run',
    'active_mission_run',
    'level',
  ]);

  /** @param {string | null | undefined} code */
  function errorText(code) {
    if (code && ERROR_CODES.has(code)) {
      return t(`ui.profession.error.${code}`);
    }
    return t('ui.error.data');
  }

  /** @param {string} professionId */
  async function choose(professionId) {
    if (busy) return;
    errorEl.textContent = '';
    setBusy(true);

    let status = 0;
    let data = null;
    try {
      ({ status, data } = currentId
        ? await changeProfession(professionId)
        : await chooseProfession(professionId));
    } catch (err) {
      console.error(err);
    }
    setBusy(false);
    if (closed) return;

    if (status === 200 && data?.character) {
      close();
      options.onChosen?.(data.character);
      return;
    }
    errorEl.textContent = errorText(data?.error);
  }

  cancelBtn.addEventListener('click', () => {
    if (!busy) close();
  });
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay && !busy) close();
  });

  (async () => {
    const { status, data } = await getProfession();
    if (closed) return;
    if (status !== 200) {
      errorEl.textContent = t('ui.error.data');
      return;
    }
    currentId = data.current ?? null;
    title.textContent = currentId
      ? t('ui.profession.change_title')
      : t('ui.profession.title');
    warning.textContent = `⚠ ${currentId
      ? t('ui.profession.warning_change', { cost: data.changeCost ?? 0 })
      : t('ui.profession.warning_choose')}`;
    const playerLevel = data.level ?? options.level ?? 1;
    for (const profession of data.available ?? []) {
      grid.append(buildCard(profession, choose, currentId, playerLevel));
    }
  })();

  return true;
}
