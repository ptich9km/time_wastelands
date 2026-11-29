// v0.4: character creation — name, gender and the starting stat allocation.
// The budget and the per-stat ranges mirror server/game/entities/character.ts;
// the server validates everything again and is the source of truth.

import { t } from '../i18n.js';
import { createAccountCharacter } from '../api.js';

const STAT_KEYS = ['str', 'agi', 'int', 'end', 'per', 'intel'];
const POINTS = 12;
const MIN = { str: 1, agi: 1, int: 1, end: 1, per: 0, intel: 0 };
const MAX_STAT = 8;
const DEFAULT_STATS = { str: 3, agi: 3, int: 3, end: 3, per: 0, intel: 0 };
const NAME_RE = /^[\p{L}0-9 \-]{2,20}$/u;

const KNOWN_ERRORS = new Set([
  'invalid_name',
  'name_taken',
  'character_limit',
  'invalid_stats',
  'invalid_gender',
]);

function spent(stats) {
  return STAT_KEYS.reduce((sum, key) => sum + stats[key], 0);
}

// options: { onCreated(character, characters), onBack() }
export function renderCharacterCreate(root, options = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'char-create';

  const header = document.createElement('div');
  header.className = 'char-create-header';
  const title = document.createElement('h2');
  title.textContent = t('ui.character.create.title');
  header.append(title);
  if (options.onBack) {
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'btn btn-secondary char-create-back';
    back.textContent = t('ui.character.create.back');
    back.addEventListener('click', () => options.onBack());
    header.append(back);
  }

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

  let gender = 'male';

  const statsPanel = document.createElement('div');
  statsPanel.className = 'panel char-create-stats';

  const pointsLine = document.createElement('p');
  pointsLine.className = 'char-create-points';

  const rows = {};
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

  wrap.append(header, nameLabel, genderBlock, statsPanel, actions, errorEl);
  root.replaceChildren(wrap);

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
        renderGender();
      });
      genderButtons.append(btn);
    }
  }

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
      const { status, data } = await createAccountCharacter(name, gender, { ...stats });
      if (status === 201) {
        options.onCreated?.(data?.character ?? null, data?.characters ?? []);
        return;
      }
      const code = data?.error;
      showError(
        KNOWN_ERRORS.has(code) ? t(`ui.character.create.error.${code}`) : t('ui.error.data'),
      );
    } catch (err) {
      console.error(err);
      showError(t('ui.error.data'));
    } finally {
      submit.disabled = false;
    }
  });

  renderGender();
  renderStats();
  nameInput.focus();
}
