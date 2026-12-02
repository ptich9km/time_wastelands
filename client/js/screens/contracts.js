// v0.6-LAN3: repeatable contract board and caravan routes.

import {
  getContracts,
  acceptContract,
  claimContract,
  abandonContract,
} from '../api.js';
import { t } from '../i18n.js';

export async function renderContracts(root, options = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'screen contracts-screen';
  const head = document.createElement('div');
  head.className = 'location-head';
  const title = document.createElement('h2');
  title.className = 'location-title';
  title.textContent = t('ui.contracts.title');
  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  const back = document.createElement('button');
  back.className = 'btn btn-secondary';
  back.textContent = t('ui.contracts.button.back');
  back.addEventListener('click', () => options.onBack?.());
  const char = document.createElement('button');
  char.className = 'btn btn-secondary';
  char.textContent = t('ui.contracts.button.character');
  char.addEventListener('click', () => options.onCharacter?.());
  buttons.append(back, char);
  head.append(title, buttons);

  const errorEl = document.createElement('p');
  errorEl.className = 'inline-error';
  const messageEl = document.createElement('p');
  messageEl.className = 'location-action-message';
  const list = document.createElement('div');
  list.className = 'contract-list';
  wrap.append(head, errorEl, messageEl, list);
  root.replaceChildren(wrap);

  let state = null;

  async function load() {
    const res = await getContracts();
    if (res.status !== 200) {
      errorEl.textContent = t(`ui.contract.error.${res.data?.error ?? 'no_character'}`);
      return;
    }
    state = res.data;
    if (state.character) options.onCharacterUpdated?.(state.character);
    render();
  }

  async function act(action, successKey) {
    errorEl.textContent = '';
    messageEl.textContent = '';
    const res = await action();
    if (res.status !== 200) {
      errorEl.textContent = t(`ui.contract.error.${res.data?.error ?? 'not_found'}`);
      return;
    }
    if (res.data.character) options.onCharacterUpdated?.(res.data.character);
    if (successKey) messageEl.textContent = t(successKey);
    await load();
  }

  function rewardText(contract) {
    const parts = [];
    if (contract.rewards.money) parts.push(t('ui.contract.reward.money', { n: contract.rewards.money }));
    if (contract.rewards.xp) parts.push(t('ui.contract.reward.xp', { n: contract.rewards.xp }));
    if (contract.rewards.reputation) {
      parts.push(
        t('ui.contract.reward.reputation', {
          n: contract.rewards.reputation.amount,
          faction: t(`faction.${contract.rewards.reputation.factionId}.name`),
        }),
      );
    }
    for (const item of contract.rewards.items ?? []) {
      parts.push(t('ui.contract.reward.item', { item: t(`item.${item.itemId}.name`), n: item.qty }));
    }
    return parts.join(' · ');
  }

  function card(entry) {
    const el = document.createElement('div');
    el.className = `panel contract-card status-${entry.status}`;
    const top = document.createElement('div');
    top.className = 'contract-card-head';
    const name = document.createElement('h3');
    name.textContent = t(entry.nameKey);
    const status = document.createElement('span');
    status.className = `contract-status status-${entry.status}`;
    status.textContent = t(`ui.contract.status.${entry.status}`);
    top.append(name, status);

    const desc = document.createElement('p');
    desc.className = 'location-meta';
    desc.textContent = t(entry.descriptionKey);

    const route = document.createElement('p');
    route.className = 'contract-route';
    route.textContent = entry.destinationNameKey
      ? t('ui.contract.route', {
          from: t(entry.locationNameKey),
          to: t(entry.destinationNameKey),
        })
      : t('ui.contract.local', { location: t(entry.locationNameKey) });

    const progress = document.createElement('p');
    progress.className = 'contract-progress';
    progress.textContent = t('ui.contract.progress', {
      cur: Math.min(entry.progress, entry.qty),
      total: entry.qty,
    });
    const bar = document.createElement('div');
    bar.className = 'contract-progress-bar';
    const fill = document.createElement('div');
    fill.style.width = `${entry.qty > 0 ? Math.min(100, (entry.progress / entry.qty) * 100) : 0}%`;
    bar.append(fill);

    const reward = document.createElement('p');
    reward.className = 'contract-reward';
    reward.textContent = t('ui.contract.rewards', { rewards: rewardText(entry) });

    const actions = document.createElement('div');
    actions.className = 'screen-buttons';
    if (entry.status === 'available') {
      const accept = document.createElement('button');
      accept.className = 'btn';
      accept.textContent = t('ui.contract.button.accept');
      accept.disabled = !entry.canAccept;
      if (entry.reason) {
        accept.title = t(`ui.contract.reason.${entry.reason}`, {
          level: entry.minLevel,
          location: t(entry.locationNameKey),
        });
      }
      accept.addEventListener('click', () =>
        void act(() => acceptContract(entry.contractId), 'ui.contract.accepted'),
      );
      actions.append(accept);
    } else if (entry.status === 'active') {
      const claim = document.createElement('button');
      claim.className = 'btn';
      claim.textContent = t('ui.contract.button.claim');
      claim.disabled = !entry.canClaim;
      if (entry.reason) {
        claim.title = t(`ui.contract.reason.${entry.reason}`);
      }
      claim.addEventListener('click', () =>
        void act(() => claimContract(entry.contractId), 'ui.contract.claimed'),
      );
      const abandon = document.createElement('button');
      abandon.className = 'btn btn-secondary';
      abandon.textContent = t('ui.contract.button.abandon');
      abandon.addEventListener('click', () =>
        void act(() => abandonContract(entry.contractId), 'ui.contract.abandoned'),
      );
      actions.append(claim, abandon);
    } else {
      const cooldown = document.createElement('p');
      cooldown.className = 'location-meta';
      cooldown.textContent = entry.cooldownUntil
        ? t('ui.contract.cooldown_until', {
            when: new Date(entry.cooldownUntil).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          })
        : t('ui.contract.status.cooldown');
      actions.append(cooldown);
    }

    el.append(top, desc, route, progress, bar, reward, actions);
    return el;
  }

  function render() {
    list.replaceChildren();
    const contracts = state?.contracts ?? [];
    const relevant = contracts.filter(
      (entry) =>
        entry.status === 'active' ||
        entry.status === 'cooldown' ||
        entry.locationId === state.locationId,
    );
    if (relevant.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta';
      empty.textContent = t('ui.contracts.empty');
      list.append(empty);
      return;
    }
    for (const entry of relevant) list.append(card(entry));
  }

  await load();
}
