// v1.74: PIN gate in front of the parental-control settings. The parent knows
// the PIN; a child who clicks the settings entry gets a password prompt and
// cannot reach the screen without it. Verification is server-side
// (POST /api/parental-control/verify-pin), so the attempt limiter applies.

import { t } from '../../i18n.js';

/**
 * Resolves with the PIN to use for subsequent saves, or null when the entry
 * is denied (cancel / locked):
 * - `''`  — no PIN set on the account, settings are open;
 * - `string` — server-verified PIN (the settings screen reuses it);
 * - `null` — user cancelled or the attempt limiter locked the account.
 * @returns {Promise<string | null>}
 */
export async function openParentalPinGate() {
  let pinSet = false;
  try {
    const res = await fetch('/api/parental-control/status');
    const data = await res.json().catch(() => null);
    pinSet = Boolean(data?.pinSet);
  } catch {
    // If the status cannot be read, treat the entry as protected: without a
    // PIN check a child could reach the screen during a server hiccup.
    pinSet = true;
  }
  if (!pinSet) return '';
  return promptForPin('');
}

/**
 * Runs the PIN dialog until the server accepts the code, the user cancels or
 * the attempt limiter locks the account.
 * @param {string} initialError
 * @returns {Promise<string | null>}
 */
function promptForPin(initialError) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'pc-pin-overlay';
    const card = document.createElement('div');
    card.className = 'pc-pin-card pc-gate-card';
    card.innerHTML = `
      <div class="pc-pin-title">${t('ui.pc.pin.modal_title')}</div>
      <p class="pc-pin-hint">${t('ui.pc.pin.modal_hint')}</p>
      <input class="pc-pin-input" id="pc-pin-modal-input" type="password" inputmode="numeric" autocomplete="off" maxlength="8" aria-label="${t('ui.pc.pin.field')}">
      <p class="pc-pin-error inline-error" hidden></p>
      <div class="pc-pin-actions">
        <button type="button" class="btn btn-secondary" data-pin-cancel>${t('ui.pc.pin.cancel')}</button>
        <button type="button" class="btn" data-pin-go>${t('ui.pc.pin.continue')}</button>
      </div>
    `;
    overlay.append(card);
    document.body.append(overlay);

    const input = /** @type {HTMLInputElement | null} */ (card.querySelector('#pc-pin-modal-input'));
    const errorEl = /** @type {HTMLElement | null} */ (card.querySelector('.pc-pin-error'));
    const goBtn = /** @type {HTMLButtonElement | null} */ (card.querySelector('[data-pin-go]'));
    const cancelBtn = /** @type {HTMLButtonElement | null} */ (card.querySelector('[data-pin-cancel]'));

    /** @param {string} message */
    function showError(message) {
      if (!errorEl) return;
      errorEl.textContent = message;
      errorEl.hidden = !message;
    }

    function close() {
      overlay.remove();
    }

    async function submit() {
      const pin = input?.value ?? '';
      if (!pin) {
        showError(t('ui.pc.error.pc_pin_required'));
        return;
      }
      if (goBtn) goBtn.disabled = true;
      try {
        const res = await fetch('/api/parental-control/verify-pin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok) {
          close();
          resolve(pin);
          return;
        }
        if (data?.error === 'pc_pin_locked') {
          showError(t('ui.pc.pin.locked'));
        } else {
          showError(t('ui.pc.pin.wrong'));
        }
      } catch {
        showError(t('ui.pc.error.save'));
      }
      if (goBtn) goBtn.disabled = false;
      input?.focus();
      input?.select();
    }

    goBtn?.addEventListener('click', () => { void submit(); });
    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        void submit();
      }
    });
    cancelBtn?.addEventListener('click', () => {
      close();
      resolve(null);
    });
    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay) {
        close();
        resolve(null);
      }
    });
    showError(initialError);
    input?.focus();
  });
}
