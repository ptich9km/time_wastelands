// Parental control settings screen («Родительский контроль»). The blocking
// mini-game overlay itself lives in overlay.js and is opened by api.js when
// the server rejects a gated action. The screen is reached only through the
// PIN gate on the character-select screen (pin-modal.js); the server still
// verifies the PIN on every protected save.

import { t } from '../../i18n.js';

const GRADES = ['1', '2', '3', '4', '5'];
const SEMESTERS = ['1', '2'];

/** @param {string} value */
function parseDifficulty(value) {
  const raw = String(value ?? '');
  const [grade, semester] = raw.split('_');
  return {
    grade: GRADES.includes(grade) ? grade : '1',
    semester: SEMESTERS.includes(semester) ? semester : '1',
    value: `${GRADES.includes(grade) ? grade : '1'}_${SEMESTERS.includes(semester) ? semester : '1'}`,
  };
}

/**
 * Settings screen: enable/disable the gate and pick the school difficulty.
 * Settings live on the account, so every character of the account shares them.
 * Changes while the gate is on require the PIN (server-verified); enabling
 * from scratch sets a new PIN that the parent keeps secret.
 * @typedef {{ character?: any, pin?: string, onBack?: () => void, onCharacterUpdated?: (c: any) => void }} PcScreenOptions
 */

/**
 * @param {HTMLElement} root
 * @param {PcScreenOptions} options
 */
export function renderParentalControl(root, options) {
  root.innerHTML = `
    <div class="parental-control-screen compact-window">
      <div class="pc-header">
        <h2>${t('ui.pc.title')}</h2>
        <p class="pc-subtitle">${t('ui.pc.subtitle')}</p>
      </div>
      <div class="pc-body">
        <div class="pc-card" id="pc-status-card">
          <div class="pc-card-title">${t('ui.pc.status.title')}</div>
          <p>${t('ui.pc.status.mode')}: <strong id="pc-status-badge">…</strong></p>
          <p>${t('ui.pc.status.level')}: <span id="pc-level-display">—</span></p>
          <p class="pc-error inline-error" id="pc-error" hidden></p>
          <div class="pc-pin-row" id="pc-pin-row" hidden>
            <label class="pc-label">${t('ui.pc.pin.field')}
              <input id="pc-pin-input" type="password" inputmode="numeric" autocomplete="off" maxlength="8">
            </label>
          </div>
          <div class="pc-pin-row" id="pc-newpin-row" hidden>
            <label class="pc-label">${t('ui.pc.pin.new_field')}
              <input id="pc-newpin-input" type="password" inputmode="numeric" autocomplete="off" maxlength="8">
            </label>
            <p class="pc-note">${t('ui.pc.pin.new_note')}</p>
          </div>
          <button class="btn" id="pc-toggle-btn" type="button">${t('ui.pc.loading')}</button>
        </div>
        <div class="pc-card" id="pc-settings-card">
          <div class="pc-card-title">${t('ui.pc.difficulty.title')}</div>
          <label class="pc-label">${t('ui.pc.difficulty.grade')}
            <select id="pc-grade-select">
              ${GRADES.map((g) => `<option value="${g}">${t('ui.pc.grade_label', { grade: g })}</option>`).join('')}
            </select>
          </label>
          <label class="pc-label">${t('ui.pc.difficulty.semester')}
            <select id="pc-semester-select">
              ${SEMESTERS.map((s) => `<option value="${s}">${t('ui.pc.semester_label', { semester: s })}</option>`).join('')}
            </select>
          </label>
          <button class="btn" id="pc-save-btn" type="button">${t('ui.pc.difficulty.save')}</button>
          <p class="pc-note">${t('ui.pc.difficulty.note')}</p>
        </div>
      </div>
      <div class="pc-footer">
        <button class="btn btn-secondary" id="pc-back-btn" type="button">${t('ui.pc.button.back')}</button>
      </div>
    </div>
  `;

  const statusBadge = root.querySelector('#pc-status-badge');
  const levelDisplay = root.querySelector('#pc-level-display');
  const toggleBtn = /** @type {HTMLButtonElement | null} */ (root.querySelector('#pc-toggle-btn'));
  const gradeSelect = /** @type {HTMLSelectElement | null} */ (root.querySelector('#pc-grade-select'));
  const semesterSelect = /** @type {HTMLSelectElement | null} */ (root.querySelector('#pc-semester-select'));
  const saveBtn = /** @type {HTMLButtonElement | null} */ (root.querySelector('#pc-save-btn'));
  const backBtn = root.querySelector('#pc-back-btn');
  const errorEl = /** @type {HTMLElement | null} */ (root.querySelector('#pc-error'));
  const pinRow = /** @type {HTMLElement | null} */ (root.querySelector('#pc-pin-row'));
  const pinInput = /** @type {HTMLInputElement | null} */ (root.querySelector('#pc-pin-input'));
  const newPinRow = /** @type {HTMLElement | null} */ (root.querySelector('#pc-newpin-row'));
  const newPinInput = /** @type {HTMLInputElement | null} */ (root.querySelector('#pc-newpin-input'));

  let enabled = Number(options.character?.parental_control ?? 0) === 1;
  let difficulty = typeof options.character?.difficulty_level === 'string'
    ? options.character.difficulty_level
    : null;
  // PIN verified by the entry modal; the screen reuses it for saves and
  // updates it when the parent rotates the code. Never persisted.
  let pin = typeof options.pin === 'string' ? options.pin : '';
  let pinSet = false;

  /** @param {string} message */
  function showError(message) {
    if (!errorEl) return;
    errorEl.textContent = message;
    errorEl.hidden = !message;
  }

  /** @returns {string} */
  function levelText() {
    if (!difficulty) return t('ui.pc.level_none');
    const d = parseDifficulty(difficulty);
    return t('ui.pc.level_value', { grade: d.grade, semester: d.semester });
  }

  /** @returns {void} */
  function updateUI() {
    if (statusBadge) statusBadge.textContent = enabled ? t('ui.pc.status.on') : t('ui.pc.status.off');
    if (levelDisplay) levelDisplay.textContent = levelText();
    if (toggleBtn) {
      toggleBtn.textContent = enabled ? t('ui.pc.toggle.off') : t('ui.pc.toggle.on');
      toggleBtn.disabled = false;
    }
    if (saveBtn) saveBtn.disabled = false;
    const d = parseDifficulty(difficulty ?? '1_1');
    if (gradeSelect) gradeSelect.value = d.grade;
    if (semesterSelect) semesterSelect.value = d.semester;
    // Existing PIN field: shown when the account already has a PIN, prefilled
    // with the value verified at the entry modal.
    if (pinRow) pinRow.hidden = !pinSet;
    if (pinInput && !pinInput.value && pin) pinInput.value = pin;
    // New PIN field: only before the parent has set one.
    if (newPinRow) newPinRow.hidden = pinSet;
  }

  /** @returns {void} */
  function notifyCharacterUpdated() {
    if (!options.character || typeof options.onCharacterUpdated !== 'function') return;
    options.onCharacterUpdated({
      ...options.character,
      parental_control: enabled ? 1 : 0,
      difficulty_level: difficulty,
    });
  }

  /**
   * Server error codes to the localized line; PIN problems reveal the inputs
   * so the user can enter or set the code.
   * @param {string | undefined} code
   */
  function errorText(code) {
    if (code === 'pc_pin_required') {
      if (pinRow) pinRow.hidden = false;
      return t('ui.pc.error.pc_pin_required');
    }

    if (code === 'pc_pin_invalid') return t('ui.pc.error.pc_pin_invalid');
    if (code === 'pc_pin_locked') return t('ui.pc.error.pc_pin_locked');
    if (code === 'invalid_pin') return t('ui.pc.error.invalid_pin');
    return t('ui.pc.error.save');
  }

  async function loadStatus() {
    try {
      const res = await fetch('/api/parental-control/status');
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) throw new Error(data?.error || 'status_failed');
      enabled = Number(data.parental_control ?? 0) === 1;
      if (typeof data.difficulty_level === 'string') difficulty = data.difficulty_level;
      pinSet = Boolean(data.pinSet);
      showError('');
    } catch {
      showError(t('ui.pc.error.load'));
    }
    updateUI();
  }

  /** @param {{ enabled?: boolean, difficulty?: string }} patch */
  async function saveSetting(patch) {
    if (toggleBtn) toggleBtn.disabled = true;
    if (saveBtn) saveBtn.disabled = true;
    /** @type {Record<string, unknown>} */
    const body = { ...patch };
    const typedPin = pinInput?.value ?? '';
    const typedNewPin = newPinInput?.value ?? '';
    if (pinSet && typedPin) {
      pin = typedPin;
      body.pin = typedPin;
    }
    if (!pinSet && typedNewPin) body.newPin = typedNewPin;
    try {
      const res = await fetch('/api/parental-control/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) throw new Error(data?.error || 'save_failed');
      enabled = Number(data.parental_control ?? 0) === 1;
      if (typeof data.difficulty_level === 'string') difficulty = data.difficulty_level;
      // A successful enable/disable with a new PIN makes it the current one.
      if (!pinSet && typeof body.newPin === 'string' && body.newPin) {
        pinSet = true;
        pin = body.newPin;
      }
      showError('');
      notifyCharacterUpdated();
    } catch (err) {
      showError(errorText(err instanceof Error ? err.message : undefined));
    }
    updateUI();
  }

  toggleBtn?.addEventListener('click', () => {
    void saveSetting({ enabled: !enabled });
  });
  saveBtn?.addEventListener('click', () => {
    void saveSetting({ difficulty: `${gradeSelect?.value ?? '1'}_${semesterSelect?.value ?? '1'}` });
  });
  backBtn?.addEventListener('click', () => options.onBack?.());

  updateUI();
  void loadStatus();
}
