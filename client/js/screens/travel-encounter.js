// v0.5: a faction patrol met on the road. The name carries the faction icon;
// clicking the icon opens the attack confirmation.

import { attackFactionNpc } from '../api.js';
import { getLang, t } from '../i18n.js';

/**
 * @typedef {object} TravelEncounter
 * @property {string} nameKey
 * @property {string} factionId
 * @property {string} icon
 * @property {string} factionNameKey
 * @property {string} lineKey
 * @property {string} npcId
 */

/**
 * @typedef {object} TravelEncounterOptions
 * @property {() => void} onPass
 * @property {(battleId: string) => void} onAttack
 */

/**
 * @param {TravelEncounter} encounter
 * @param {TravelEncounterOptions} options
 */
export function showTravelEncounter(encounter, options) {
  const overlay = document.createElement('div');
  overlay.className = 'encounter-overlay';

  const panel = document.createElement('div');
  panel.className = 'encounter-panel';

  const head = document.createElement('div');
  head.className = 'encounter-head';
  const title = document.createElement('h3');
  title.className = 'encounter-title';
  title.textContent = t('ui.encounter.title');
  head.append(title);

  const chat = document.createElement('div');
  chat.className = 'encounter-chat';
  const nameRow = document.createElement('div');
  nameRow.className = 'encounter-name-row';
  const name = document.createElement('div');
  name.className = 'encounter-name';
  name.textContent = t(encounter.nameKey);
  const factionBtn = document.createElement('button');
  factionBtn.className = 'encounter-faction';
  factionBtn.type = 'button';
  factionBtn.dataset.faction = encounter.factionId;
  factionBtn.textContent = encounter.icon;
  factionBtn.title = t(encounter.factionNameKey);
  nameRow.append(name, factionBtn);
  const line = document.createElement('p');
  line.className = 'encounter-line';
  line.textContent = t(encounter.lineKey);
  chat.append(nameRow, line);

  const hint = document.createElement('p');
  hint.className = 'encounter-hint';
  hint.textContent = t('ui.encounter.hint');

  const actions = document.createElement('div');
  actions.className = 'encounter-actions';
  const passBtn = document.createElement('button');
  passBtn.className = 'btn btn-secondary';
  passBtn.textContent = t('ui.encounter.pass');
  actions.append(passBtn);

  const confirm = document.createElement('div');
  confirm.className = 'encounter-confirm hidden';
  const question = document.createElement('p');
  question.className = 'encounter-question';
  question.textContent = t('ui.encounter.confirm', {
    name: t(encounter.nameKey),
    faction: t(encounter.factionNameKey),
  });
  const confirmActions = document.createElement('div');
  confirmActions.className = 'encounter-actions';
  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'btn btn-secondary';
  cancelBtn.textContent = t('ui.encounter.cancel');
  const attackBtn = document.createElement('button');
  attackBtn.className = 'btn btn-danger';
  attackBtn.textContent = t('ui.encounter.attack');
  confirmActions.append(cancelBtn, attackBtn);
  confirm.append(question, confirmActions);

  const error = document.createElement('p');
  error.className = 'inline-error';

  panel.append(head, chat, hint, actions, confirm, error);
  overlay.append(panel);
  document.body.append(overlay);

  const close = () => overlay.remove();

  factionBtn.addEventListener('click', () => {
    confirm.classList.remove('hidden');
    hint.classList.add('hidden');
    actions.classList.add('hidden');
    attackBtn.focus();
  });
  cancelBtn.addEventListener('click', () => {
    confirm.classList.add('hidden');
    hint.classList.remove('hidden');
    actions.classList.remove('hidden');
  });
  passBtn.addEventListener('click', () => {
    close();
    options.onPass();
  });
  attackBtn.addEventListener('click', async () => {
    attackBtn.disabled = true;
    cancelBtn.disabled = true;
    error.textContent = '';
    const res = await attackFactionNpc(encounter.npcId, getLang());
    if (res.status === 201 && res.data?.battleId) {
      close();
      options.onAttack(res.data.battleId);
      return;
    }
    attackBtn.disabled = false;
    cancelBtn.disabled = false;
    error.textContent = t('ui.encounter.attack_error');
  });
}
