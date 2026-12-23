// v0.4: character selection screen — list, create (max six) and delete.
// Entering the game selects the character on the server session and reports
// the id back so the router can load it.

import { t } from '../i18n.js';
import { authLogout, deleteCharacter, getCharacters, selectCharacter } from '../api.js';
import { characterPortrait } from '../icons.js';

const KNOWN_ERRORS = new Set(['not_found']);

/**
 * @param {string} code
 * @returns {string}
 */
function errorText(code) {
  return KNOWN_ERRORS.has(code) ? t(`ui.select.error.${code}`) : t('ui.error.data');
}

/**
 * @typedef {object} SelectCharacterRow
 * @property {number} id
 * @property {string} name
 * @property {number} level
 * @property {number} hp_current
 * @property {number} hp_max
 * @property {number} money
 * @property {string} [gender]
 * @property {string} [portrait]
 * @property {boolean} [has_custom_portrait]
 */

/**
 * @typedef {object} CharacterCardOptions
 * @property {(id: number) => void} onPlay
 * @property {(id: number) => void} onDelete
 */

/**
 * @param {SelectCharacterRow} entry
 * @param {CharacterCardOptions} options
 * @returns {HTMLElement}
 */
function characterCard(entry, options) {
  const card = document.createElement('div');
  card.className = 'select-card';

  const portrait = characterPortrait(entry, 'select-portrait');

  const name = document.createElement('h3');
  name.className = 'select-card-name';
  name.textContent = entry.name;

  const meta = document.createElement('p');
  meta.className = 'select-card-meta';
  meta.textContent = t('ui.select.card_meta', {
    level: entry.level,
    hp: entry.hp_current,
    hpMax: entry.hp_max,
    money: entry.money,
  });

  const actions = document.createElement('div');
  actions.className = 'select-card-actions';

  const play = document.createElement('button');
  play.type = 'button';
  play.className = 'btn select-play';
  play.textContent = t('ui.select.play');
  play.addEventListener('click', () => options.onPlay(entry.id));

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'btn btn-danger select-delete';
  remove.textContent = t('ui.select.delete');
  remove.title = t('ui.select.delete_confirm');
  remove.addEventListener('click', () => {
    if (remove.dataset.confirm !== '1') {
      remove.dataset.confirm = '1';
      remove.textContent = t('ui.select.delete_confirm');
      return;
    }
    options.onDelete(entry.id);
  });

  actions.append(play, remove);
  card.append(portrait, name, meta, actions);
  return card;
}

/**
 * @typedef {object} CharacterSelectOptions
 * @property {{ login: string } | null} [account]
 * @property {SelectCharacterRow[]} [characters]
 * @property {(character: any, characterId: number) => void} [onCharacterSelected]
 * @property {() => void} [onLogout]
 * @property {() => void} [onCreate]
 * @property {() => void} [onOpenSettings]
 * @property {(characters: SelectCharacterRow[]) => void} [onCharactersChanged]
 */

/**
 * options: { account, characters, onCharacterSelected(), onLogout() }
 * @param {HTMLElement} root
 * @param {CharacterSelectOptions} [options]
 */
export function renderCharacterSelect(root, options = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'select-screen';

  const header = document.createElement('div');
  header.className = 'select-header';

  const title = document.createElement('h2');
  title.className = 'select-title';
  title.textContent = t('ui.select.title');

  const account = document.createElement('span');
  account.className = 'select-account';
  account.textContent = options.account?.login
    ? t('ui.select.logged_in_as', { login: options.account.login })
    : '';

  const logoutBtn = document.createElement('button');
  logoutBtn.type = 'button';
  logoutBtn.className = 'btn btn-secondary select-logout';
  logoutBtn.textContent = t('ui.select.logout');
  logoutBtn.addEventListener('click', async () => {
    logoutBtn.disabled = true;
    await authLogout().catch(() => null);
    options.onLogout?.();
  });

  // v1.74: discreet account-settings entry (parental control). The button is
  // small and unlabeled except for a neutral tooltip; the PIN modal in
  // main.js gates what happens next.
  const settingsBtn = document.createElement('button');
  settingsBtn.type = 'button';
  settingsBtn.className = 'select-settings-btn';
  settingsBtn.textContent = '⚙';
  settingsBtn.setAttribute('aria-label', t('ui.select.settings_button'));
  settingsBtn.setAttribute('title', t('ui.select.settings_button'));
  settingsBtn.addEventListener('click', () => {
    options.onOpenSettings?.();
  });

  header.append(title, account, settingsBtn, logoutBtn);

  const message = document.createElement('p');
  message.className = 'select-message';

  const list = document.createElement('div');
  list.className = 'select-list';

  const footer = document.createElement('div');
  footer.className = 'panel select-create';
  const createBtn = document.createElement('button');
  createBtn.type = 'button';
  createBtn.className = 'btn select-create-submit';
  createBtn.textContent = t('ui.select.create');
  createBtn.addEventListener('click', () => options.onCreate?.());
  footer.append(createBtn);

  wrap.append(header, message, list, footer);
  root.replaceChildren(wrap);

  let characters = options.characters ?? [];

  function renderLimit() {
    const full = characters.length >= 6;
    footer.hidden = full;
  }

  function paint() {
    list.replaceChildren();
    if (characters.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'select-empty';
      empty.textContent = t('ui.select.empty');
      list.append(empty);
    } else {
      for (const entry of characters) {
        list.append(
          characterCard(entry, {
            onPlay: async (id) => {
              message.textContent = '';
              const { status, data } = await selectCharacter(id);
              if (status !== 200) {
                message.textContent = errorText(data?.error);
                return;
              }
              options.onCharacterSelected?.(data.character ?? null, data.activeCharacterId ?? id);
            },
            onDelete: async (id) => {
              message.textContent = '';
              const { status, data } = await deleteCharacter(id);
              if (status !== 200) {
                message.textContent = errorText(data?.error);
                return;
              }
              const refreshed = await getCharacters();
              characters = refreshed.status === 200 ? (refreshed.data?.characters ?? []) : [];
              paint();
              options.onCharactersChanged?.(characters);
            },
          }),
        );
      }
    }
    message.textContent = message.textContent || '';
    renderLimit();
  }

  paint();
}
