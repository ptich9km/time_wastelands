// v0.2-C2b: dungeon end screen — completed (with rewards) or failed.
//
// The screen is reached from the dungeon route (GET /api/dungeon/current
// reported a finished run) or after a confirmed exit. It never offers a "next
// room" button: the run is over. The dungeon name comes from GET /api/dungeons.
//
// v0.2-C2b-fix: the name is resolved through the server catalog by dungeonId,
// so a failed run opened after a page reload still shows the right name.

import { getInventory } from '../api.js';
import { dungeonNameKey, loadDungeons } from '../dungeon-catalog.js';
import { t } from '../i18n.js';
import { itemIcon } from '../icons.js';

/**
 * @typedef {{ itemId: string, qty: number }} DungeonRewardItem
 */

/**
 * @param {any} item
 * @param {string} itemId
 * @returns {string}
 */
function itemName(item, itemId) {
  return item?.nameKey ? t(item.nameKey) : itemId;
}

/**
 * rewards.items is [{ itemId, qty }]; item definitions are resolved through the
 * inventory because only item ids are stored on the run.
 * @param {HTMLElement} block
 * @param {{ items?: DungeonRewardItem[] } | null | undefined} rewards
 */
async function renderRewards(block, rewards) {
  const entries = rewards?.items ?? [];
  if (entries.length === 0) {
    block.hidden = true;
    return;
  }

  const inv = await getInventory().catch(() => ({ status: 0, data: null }));
  const byId = new Map();
  for (const row of inv?.data?.items ?? []) {
    if (row.item?.id) byId.set(row.item.id, row.item);
  }

  const title = document.createElement('h3');
  title.textContent = t('ui.dungeon.result.rewards');
  const list = document.createElement('div');
  list.className = 'dungeon-result-reward-list';
  for (const entry of entries) {
    const item = byId.get(entry.itemId);
    const row = document.createElement('div');
    row.className = 'dungeon-result-reward';
    const icon = itemIcon(item, '•', 'dungeon-result-icon item-icon');
    const name = document.createElement('span');
    name.textContent = itemName(item, entry.itemId);
    const qty = document.createElement('span');
    qty.className = 'dungeon-result-qty';
    qty.textContent = `×${entry.qty}`;
    row.append(icon, name, qty);
    list.append(row);
  }
  block.replaceChildren(title, list);
}

/**
 * @typedef {object} DungeonResultParams
 * @property {'completed' | 'failed'} status
 * @property {{ items?: DungeonRewardItem[] } | null} [rewards]
 * @property {string | null} [dungeonId]
 * @property {() => void} [onLocation]
 * @property {() => void} [onCharacter]
 */

/**
 * params: { status: 'completed'|'failed', rewards, dungeonId, onLocation, onCharacter }
 * @param {HTMLElement} container
 * @param {DungeonResultParams} params
 */
export async function renderDungeonResult(container, params) {
  const { status, rewards = null, dungeonId = null, onLocation, onCharacter } = params;
  const completed = status === 'completed';
  const catalog = await loadDungeons();
  const nameKey = dungeonNameKey(catalog, dungeonId);

  const wrap = document.createElement('div');
  wrap.className = `dungeon-result ${completed ? 'completed' : 'failed'}`;

  const icon = document.createElement('div');
  icon.className = 'dungeon-result-emblem';
  icon.textContent = completed ? '🏆' : '🏃';

  const title = document.createElement('h2');
  title.className = 'dungeon-result-title';
  title.textContent = t(
    completed ? 'ui.dungeon.result.title_completed' : 'ui.dungeon.result.title_failed',
  );

  wrap.append(icon, title);

  if (nameKey || dungeonId) {
    const name = document.createElement('p');
    name.className = 'dungeon-result-name';
    name.textContent = nameKey ? t(nameKey) : dungeonId;
    wrap.append(name);
  }

  const rewardsBlock = document.createElement('div');
  rewardsBlock.className = 'dungeon-result-rewards panel';
  wrap.append(rewardsBlock);
  if (completed) renderRewards(rewardsBlock, rewards);
  else rewardsBlock.hidden = true;

  const actions = document.createElement('div');
  actions.className = 'dungeon-actions';
  const backBtn = document.createElement('button');
  backBtn.className = 'btn';
  backBtn.textContent = t('ui.dungeon.result.button_location');
  backBtn.addEventListener('click', () => onLocation?.());
  actions.append(backBtn);

  if (onCharacter) {
    const charBtn = document.createElement('button');
    charBtn.className = 'btn btn-secondary';
    charBtn.textContent = t('ui.location.button.character');
    charBtn.addEventListener('click', () => onCharacter());
    actions.append(charBtn);
  }
  wrap.append(actions);

  container.replaceChildren(wrap);
}
