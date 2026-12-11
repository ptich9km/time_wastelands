// v0.4: character creation — name, gender and the starting stat allocation.
// The budget and the per-stat ranges mirror server/game/entities/character.ts;
// the server validates everything again and is the source of truth.

import { t } from '../i18n.js';
import { createAccountCharacter } from '../api.js';
import { defaultPortrait, portraitImage, portraitsForGender } from '../portraits.js';
import { openPortraitCrop } from './portrait-crop.js';

/**
 * @typedef {'str' | 'agi' | 'int' | 'end' | 'per' | 'intel'} StatKey
 *
 * @typedef {object} Stats
 * @property {number} str
 * @property {number} agi
 * @property {number} int
 * @property {number} end
 * @property {number} per
 * @property {number} intel
 *
 * @typedef {object} CharacterCreateOptions
 * @property {() => void} [onBack]
 * @property {(character: any, characters: any[]) => void} [onCreated]
 */

/** @type {StatKey[]} */
const STAT_KEYS = ['str', 'agi', 'int', 'end', 'per', 'intel'];
const POINTS = 12;
/** @type {Stats} */
const MIN = { str: 1, agi: 1, int: 1, end: 1, per: 0, intel: 0 };
const MAX_STAT = 8;
/** @type {Stats} */
const DEFAULT_STATS = { str: 3, agi: 3, int: 3, end: 3, per: 0, intel: 0 };
const ACCURACY_REF_AGI = 5;
const NAME_RE = /^[\p{L}0-9 -]{2,20}$/u;

const KNOWN_ERRORS = new Set([
  'invalid_name',
  'name_taken',
  'character_limit',
  'invalid_stats',
  'invalid_gender',
  'invalid_portrait',
  'invalid_portrait_image',
]);

/**
 * @param {Stats} stats
 * @returns {number}
 */
function spent(stats) {
  return STAT_KEYS.reduce((sum, key) => sum + stats[key], 0);
}

/**
 * options: { onCreated(character, characters), onBack() }
 * @param {HTMLElement} root
 * @param {CharacterCreateOptions} [options]
 */
export function renderCharacterCreate(root, options = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'char-create';

  const header = document.createElement('div');
  header.className = 'char-create-header';
  const title = document.createElement('h2');
  title.textContent = t('ui.character.create.title');
  header.append(title);
  const onBack = options.onBack;
  if (onBack) {
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'btn btn-secondary char-create-back';
    back.textContent = t('ui.character.create.back');
    back.addEventListener('click', () => onBack());
    header.append(back);
  }

  const intro = document.createElement('p');
  intro.className = 'char-create-intro';
  intro.textContent = t('ui.character.create.intro');

  const nameLabel = document.createElement('label');
  nameLabel.className = 'char-create-label';
  nameLabel.textContent = t('ui.character.create.name');
  const nameInput = document.createElement('input');
  nameInput.className = 'char-create-input';
  nameInput.type = 'text';
  nameInput.maxLength = 20;
  nameInput.autocomplete = 'off';
  nameLabel.append(nameInput);

  const genderBlock = document.createElement('div');
  genderBlock.className = 'char-create-gender';
  const genderLabel = document.createElement('span');
  genderLabel.className = 'char-create-label-text';
  genderLabel.textContent = t('ui.character.create.gender');
  const genderButtons = document.createElement('div');
  genderButtons.className = 'gender-buttons';
  genderBlock.append(genderLabel, genderButtons);

  const portraitBlock = document.createElement('div');
  portraitBlock.className = 'char-create-portrait';
  const portraitLabel = document.createElement('span');
  portraitLabel.className = 'char-create-label-text';
  portraitLabel.textContent = t('ui.character.create.portrait');
  const portraitButtons = document.createElement('div');
  portraitButtons.className = 'portrait-buttons';
  const customPortraitBlock = document.createElement('div');
  customPortraitBlock.className = 'portrait-custom';
  const portraitFile = document.createElement('input');
  portraitFile.type = 'file';
  portraitFile.accept = 'image/*';
  portraitFile.hidden = true;
  portraitFile.className = 'portrait-file';
  portraitBlock.append(portraitLabel, portraitButtons, customPortraitBlock, portraitFile);

  let gender = 'male';
  let portrait = defaultPortrait(gender);
  /** @type {string | null} */
  let customPortrait = null;

  const statsPanel = document.createElement('div');
  statsPanel.className = 'panel char-create-stats';

  const pointsLine = document.createElement('p');
  pointsLine.className = 'char-create-points';

  /** @type {Record<string, { row: HTMLElement, minus: HTMLButtonElement, value: HTMLElement, plus: HTMLButtonElement }>} */
  const rows = {};
  /** @type {Stats} */
  const stats = { ...DEFAULT_STATS };

  const preview = document.createElement('p');
  preview.className = 'char-create-preview';

  const errorEl = document.createElement('p');
  errorEl.className = 'char-create-error';

  const actions = document.createElement('div');
  actions.className = 'char-create-actions';
  const submit = document.createElement('button');
  submit.type = 'button';
  submit.className = 'btn';
  submit.textContent = t('ui.character.create.submit');
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'btn btn-secondary';
  reset.textContent = t('ui.character.create.reset');
  actions.append(submit, reset);

  wrap.append(header, intro, nameLabel, genderBlock, portraitBlock, statsPanel, actions, errorEl);
  root.replaceChildren(wrap);

  /** @param {string} text */
  const showError = (text) => {
    errorEl.textContent = text;
    errorEl.classList.add('visible');
  };

  function renderGender() {
    genderButtons.replaceChildren();
    for (const value of ['male', 'female']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-secondary gender-option';
      if (gender === value) btn.classList.add('active');
      btn.textContent = t(`ui.character.create.gender.${value}`);
      btn.addEventListener('click', () => {
        gender = value;
        portrait = defaultPortrait(gender);
        renderGender();
        renderPortraits();
      });
      genderButtons.append(btn);
    }
  }

  function renderPortraits() {
    portraitButtons.replaceChildren();
    for (const id of portraitsForGender(gender)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-secondary portrait-option';
      btn.dataset.portrait = id;
      btn.title = t(`ui.portrait.${id}`);
      if (!customPortrait && portrait === id) btn.classList.add('active');
      const img = document.createElement('img');
      img.className = 'portrait-thumb';
      img.src = portraitImage(id);
      img.alt = '';
      const label = document.createElement('span');
      label.className = 'portrait-option-name';
      label.textContent = t(`ui.portrait.${id}`);
      btn.append(img, label);
      btn.addEventListener('click', () => {
        customPortrait = null;
        portrait = id;
        renderPortraits();
      });
      portraitButtons.append(btn);
    }

    customPortraitBlock.replaceChildren();
    if (customPortrait) {
      const picked = document.createElement('div');
      picked.className = 'portrait-option portrait-option-custom active';
      const img = document.createElement('img');
      img.className = 'portrait-thumb';
      img.src = customPortrait;
      img.alt = '';
      const label = document.createElement('span');
      label.className = 'portrait-option-name';
      label.textContent = t('ui.character.create.crop.custom');
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.className = 'btn btn-secondary portrait-clear';
      clear.textContent = t('ui.character.create.crop.clear');
      clear.addEventListener('click', () => {
        customPortrait = null;
        renderPortraits();
      });
      picked.append(img, label);
      customPortraitBlock.append(picked);
      const change = document.createElement('button');
      change.type = 'button';
      change.className = 'btn btn-secondary portrait-upload';
      change.textContent = t('ui.character.create.crop.change');
      change.addEventListener('click', () => portraitFile.click());
      customPortraitBlock.append(clear, change);
    } else {
      const upload = document.createElement('button');
      upload.type = 'button';
      upload.className = 'btn btn-secondary portrait-upload';
      upload.textContent = t('ui.character.create.crop.upload');
      upload.addEventListener('click', () => portraitFile.click());
      customPortraitBlock.append(upload);
    }
  }

  portraitFile.addEventListener('change', async () => {
    const file = portraitFile.files?.[0];
    portraitFile.value = '';
    if (!file) return;
    try {
      const cropped = await openPortraitCrop(file);
      if (cropped) {
        customPortrait = cropped;
        renderPortraits();
      }
    } catch (err) {
      console.error(err);
      showError(t('ui.character.create.crop.error'));
    }
  });

  function renderStats() {
    const left = POINTS - spent(stats);
    pointsLine.textContent = t('ui.character.create.points', { n: left });
    pointsLine.classList.toggle('empty', left === 0);

    for (const key of STAT_KEYS) {
      const row = rows[key];
      row.value.textContent = String(stats[key]);
      row.minus.disabled = stats[key] <= MIN[key];
      row.plus.disabled = stats[key] >= MAX_STAT || left <= 0;
    }

    preview.textContent = [
      t('ui.character.create.hp_preview', { hp: 50 + 5 * stats.end }),
      t('ui.character.create.ap_preview', { ap: 15 + 2 * stats.end }),
      // Preview only, mirrors the server formula in battle/formulas.ts:
      // chance = 100 × max(PER, 1) / AGI, clamped 5..95. Reference agility 5 is
      // a typical level 1-2 opponent, so the number stays comparable.
      t('ui.character.create.accuracy_preview', {
        chance: Math.min(95, Math.max(5, Math.round((100 * Math.max(stats.per, 1)) / ACCURACY_REF_AGI))),
        agi: ACCURACY_REF_AGI,
      }),
    ].join('  ·  ');
  }

  for (const key of STAT_KEYS) {
    const row = document.createElement('div');
    row.className = 'char-create-stat';

    const label = document.createElement('span');
    label.className = 'char-create-stat-name';
    label.textContent = t(`ui.stat.${key}`);

    const minus = document.createElement('button');
    minus.type = 'button';
    minus.className = 'btn btn-secondary stat-btn stat-minus';
    minus.textContent = '−';
    minus.addEventListener('click', () => {
      if (stats[key] <= MIN[key]) return;
      stats[key] -= 1;
      renderStats();
    });

    const value = document.createElement('span');
    value.className = 'char-create-stat-value';

    const plus = document.createElement('button');
    plus.type = 'button';
    plus.className = 'btn btn-secondary stat-btn stat-plus';
    plus.textContent = '+';
    plus.addEventListener('click', () => {
      if (stats[key] >= MAX_STAT || spent(stats) >= POINTS) return;
      stats[key] += 1;
      renderStats();
    });

    row.append(label, minus, value, plus);
    statsPanel.append(row);
    rows[key] = { row, minus, value, plus };
  }
  statsPanel.append(pointsLine, preview);

  reset.addEventListener('click', () => {
    Object.assign(stats, DEFAULT_STATS);
    renderStats();
  });

  submit.addEventListener('click', async () => {
    errorEl.textContent = '';
    errorEl.classList.remove('visible');
    const name = nameInput.value.trim();
    if (!NAME_RE.test(name)) {
      showError(t('ui.character.create.error.name'));
      return;
    }
    if (spent(stats) !== POINTS) {
      showError(t('ui.character.create.error.stats'));
      return;
    }
    submit.disabled = true;
    try {
      const { status, data } = await createAccountCharacter(
        name,
        gender,
        { ...stats },
        portrait,
        customPortrait,
      );
      if (status === 201) {
        options.onCreated?.(data?.character ?? null, data?.characters ?? []);
        return;
      }
      const code = data?.error;
      showError(
        code && KNOWN_ERRORS.has(code)
          ? t(`ui.character.create.error.${code}`)
          : t('ui.error.data'),
      );
    } catch (err) {
      console.error(err);
      showError(t('ui.error.data'));
    } finally {
      submit.disabled = false;
    }
  });

  renderGender();
  renderPortraits();
  renderStats();
  nameInput.focus();
}
