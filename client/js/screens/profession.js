// v0.2-B2b: profession choice modal — one-time pick, six cards, effects list.
// UI only: the catalog and the choice come from /api/profession[/choose].

import { getProfession, chooseProfession } from '../api.js';
import { t } from '../i18n.js';

const PROFESSION_ICONS = {
  stalker: '🥾',
  engineer: '🔧',
  trader: '💰',
  medic: '💊',
  mercenary: '⚔️',
  scavenger: '🎒',
};

// Effect type -> i18n key plus how the raw JSON value turns into a number.
// multipliers are "1.2 = +20%", fractions are "0.1 = 10%", flat values pass through.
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
  psi_max_flat: { key: 'psi', kind: 'plus' },
};

function effectText(effect) {
  const meta = EFFECTS[effect.type];
  if (!meta) return null;
  const raw = Number(effect.value);
  if (!Number.isFinite(raw)) return null;
  let value = raw;
  if (meta.kind === 'mult') value = Math.round((raw - 1) * 100);
  else if (meta.kind === 'fraction') value = Math.round(raw * 100);
  else value = Math.round(raw);
  return t(`ui.profession.effect.${meta.key}`, { value });
}

function buildCard(profession, onChoose) {
  const card = document.createElement('div');
  card.className = 'profession-card';

  const head = document.createElement('div');
  head.className = 'profession-card-head';
  const icon = document.createElement('span');
  icon.className = 'profession-card-icon';
  icon.textContent = PROFESSION_ICONS[profession.professionId] ?? '•';
  const name = document.createElement('span');
  name.className = 'profession-card-name';
  name.textContent = t(profession.nameKey);
  head.append(icon, name);

  const desc = document.createElement('p');
  desc.className = 'profession-card-desc';
  desc.textContent = t(profession.descriptionKey);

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
  chooseBtn.className = 'btn profession-choose-btn';
  chooseBtn.textContent = t('ui.profession.choose_confirm');
  chooseBtn.addEventListener('click', () => onChoose(profession.professionId));

  card.append(head, desc, effects, chooseBtn);
  return card;
}

/**
 * Opens the one-time profession modal over the location screen.
 * options: { current: string | null, onChosen(character) }
 * Returns false without opening when a profession is already chosen.
 */
export function openProfessionModal(options = {}) {
  if (options.current) return false;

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
  title.textContent = t('ui.profession.title');
  const warning = document.createElement('p');
  warning.className = 'profession-warning';
  warning.textContent = `⚠ ${t('ui.profession.warning')}`;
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

  function onKeyDown(event) {
    if (event.key === 'Escape' && !busy) close();
  }
  document.addEventListener('keydown', onKeyDown);

  function setBusy(value) {
    busy = value;
    for (const btn of /** @type {NodeListOf<HTMLButtonElement>} */ (
      grid.querySelectorAll('.profession-choose-btn')
    )) {
      btn.disabled = value;
    }
    cancelBtn.disabled = value;
  }

  function errorText(code) {
    if (code === 'already_chosen' || code === 'not_found') {
      return t(`ui.profession.error.${code}`);
    }
    return t('ui.error.data');
  }

  async function choose(professionId) {
    if (busy) return;
    errorEl.textContent = '';
    setBusy(true);

    let status = 0;
    let data = null;
    try {
      ({ status, data } = await chooseProfession(professionId));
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
    // Server-side guard: the catalog may arrive after the character changed.
    if (data.current) {
      close();
      return;
    }
    for (const profession of data.available ?? []) {
      grid.append(buildCard(profession, choose));
    }
  })();

  return true;
}
