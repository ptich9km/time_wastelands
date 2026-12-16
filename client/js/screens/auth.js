// v0.4: login/registration screen. The session is an HttpOnly cookie set by
// the server, so this module only renders the form and reports success.

import { t } from '../i18n.js';
import { authLogin, authRegister } from '../api.js';

const KNOWN_ERRORS = new Set([
  'invalid_credentials',
  'invalid_login',
  'invalid_password',
  'login_taken',
  'too_many_attempts',
  'local_bootstrap_required',
  'registration_closed',
  'banned',
]);

/**
 * @param {string} code
 * @returns {string}
 */
function errorText(code) {
  return KNOWN_ERRORS.has(code) ? t(`ui.auth.error.${code}`) : t('ui.error.data');
}

/**
 * @typedef {object} AuthScreenOptions
 * @property {(data: any) => void} [onAuthenticated]
 */

/**
 * options: { onAuthenticated({ account, characters, activeCharacterId }) }
 * @param {HTMLElement} root
 * @param {AuthScreenOptions} [options]
 */
export function renderAuth(root, options = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'auth-screen';

  const title = document.createElement('h2');
  title.className = 'auth-title';
  title.textContent = t('ui.auth.title');

  const subtitle = document.createElement('p');
  subtitle.className = 'auth-subtitle';
  subtitle.textContent = t('ui.auth.subtitle');

  let mode = 'login';
  const tabs = document.createElement('div');
  tabs.className = 'auth-tabs';

  const form = document.createElement('form');
  form.className = 'panel auth-form';
  form.autocomplete = 'on';

  const loginLabel = document.createElement('label');
  loginLabel.className = 'auth-label';
  loginLabel.textContent = t('ui.auth.login_label');
  const loginInput = document.createElement('input');
  loginInput.className = 'auth-input';
  loginInput.type = 'text';
  loginInput.name = 'login';
  loginInput.maxLength = 20;
  loginInput.required = true;
  loginInput.autocomplete = 'username';
  loginLabel.append(loginInput);

  const passwordLabel = document.createElement('label');
  passwordLabel.className = 'auth-label';
  passwordLabel.textContent = t('ui.auth.password_label');
  const passwordInput = document.createElement('input');
  passwordInput.className = 'auth-input';
  passwordInput.type = 'password';
  passwordInput.name = 'password';
  passwordInput.maxLength = 72;
  passwordInput.required = true;
  passwordInput.autocomplete = 'current-password';
  passwordLabel.append(passwordInput);

  const hint = document.createElement('p');
  hint.className = 'auth-hint';

  const errorEl = document.createElement('p');
  errorEl.className = 'auth-error';

  const submit = document.createElement('button');
  submit.type = 'submit';
  submit.className = 'btn auth-submit';

  form.append(loginLabel, passwordLabel, hint, errorEl, submit);
  wrap.append(title, subtitle, tabs, form);
  root.replaceChildren(wrap);

  function renderTabs() {
    tabs.replaceChildren();
    for (const tab of ['login', 'register']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-secondary auth-tab';
      if (tab === mode) btn.classList.add('active');
      btn.textContent = t(`ui.auth.tab.${tab}`);
      btn.addEventListener('click', () => {
        mode = tab;
        errorEl.textContent = '';
        passwordInput.autocomplete = tab === 'login' ? 'current-password' : 'new-password';
        renderTabs();
      });
      tabs.append(btn);
    }
    hint.textContent = t(mode === 'login' ? 'ui.auth.hint.login' : 'ui.auth.hint.register');
    submit.textContent = t(mode === 'login' ? 'ui.auth.submit_login' : 'ui.auth.submit_register');
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorEl.textContent = '';
    const login = loginInput.value.trim();
    const password = passwordInput.value;
    if (!login || !password) {
      errorEl.textContent = t('ui.auth.hint.empty');
      return;
    }
    submit.disabled = true;
    try {
      const { status, data } =
        mode === 'login'
          ? await authLogin(login, password)
          : await authRegister(login, password);
      if (status === 200 || status === 201) {
        passwordInput.value = '';
        options.onAuthenticated?.(data);
        return;
      }
      errorEl.textContent = errorText(data?.error);
    } catch (err) {
      console.error(err);
      errorEl.textContent = t('ui.error.data');
    } finally {
      submit.disabled = false;
    }
  });

  renderTabs();
  loginInput.focus();
}
