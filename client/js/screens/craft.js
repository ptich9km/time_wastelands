// v0.2-C6b: workbench screen — recipe cards with ingredient progress, the
// craft action and its inline result. The recipe data, rules and the craft
// transaction stay server-side (v0.2-C6a); this module only renders them.

import {
  getCraft,
  getCharacter,
  getInventory,
  getLocation,
  craftItem,
  claimCraft,
  upgradeItem,
} from '../api.js';
import { t } from '../i18n.js';
import { itemIcon } from '../icons.js';

// Emoji fallbacks for the items used by recipes. Names always come from the
// `item.<id>.name` i18n keys, so no user-facing text is hardcoded here.
const ITEM_ICONS = {
  bandage: '🩹',
  chemicals: '🧪',
  medkit: '🩹',
  scrap_metal: '⚙️',
  polymer: '🧬',
  wood: '🪵',
  sulfur: '🟡',
  bone_pistol: '🦴',
  pipe_carbine: '🔫',
  scrap_hand_cannon: '💥',
  bone_sniper: '🎯',
  ammo_light: '🔸',
  electronics: '🔌',
  energy_cell: '🔋',
  rat_pelt: '🐀',
  leather_jacket: '🧥',
};

const CRAFT_ERRORS = new Set([
  'not_in_city',
  'level',
  'missing_ingredients',
  'profession',
  'not_known',
  'job_in_progress',
  'not_ready',
  'no_job',
  'not_found',
  'no_character',
]);

function formatDuration(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function itemName(itemId) {
  return t(`item.${itemId}.name`);
}

function craftErrorText(recipe) {
  const code = recipe?.error;
  if (CRAFT_ERRORS.has(code)) return t(`ui.craft.error.${code}`);
  return t('ui.error.data');
}

function postErrorText(code) {
  return CRAFT_ERRORS.has(code) ? t(`ui.craft.error.${code}`) : t('ui.error.data');
}

const UPGRADE_ERRORS = new Set([
  'not_in_city',
  'not_found',
  'not_upgradable',
  'max_level',
  'invalid_upgrade',
  'not_enough_money',
]);

function upgradeErrorText(code) {
  if (code === 'no_character') return t('ui.craft.error.no_character');
  return UPGRADE_ERRORS.has(code) ? t(`ui.inventory.error.${code}`) : t('ui.error.data');
}

function formatUpgradeValue(option, level) {
  const value = Math.max(0, level) * option.perLevel;
  return option.unit === 'percent' ? `+${value}%` : `+${value}`;
}

function tabIcon(src) {
  const icon = document.createElement('img');
  icon.className = 'craft-tab-icon';
  icon.src = src;
  icon.alt = '';
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

function tabLabel(key) {
  const label = document.createElement('span');
  label.className = 'craft-tab-label';
  label.textContent = t(key);
  return label;
}

// options: { onBack(), onCharacter(), onInventory(), onCharacterUpdated(character) }
export function renderCraft(root, options = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'craft-screen';

  const head = document.createElement('div');
  head.className = 'location-head';
  const title = document.createElement('h2');
  title.className = 'location-title';
  title.textContent = t(options.titleKey ?? 'ui.craft.title');

  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  const inventoryBtn = document.createElement('button');
  inventoryBtn.className = 'btn btn-secondary';
  inventoryBtn.textContent = t('ui.craft.button.inventory');
  inventoryBtn.addEventListener('click', () => options.onInventory?.());
  const characterBtn = document.createElement('button');
  characterBtn.className = 'btn btn-secondary';
  characterBtn.textContent = t('ui.craft.button.character');
  characterBtn.addEventListener('click', () => options.onCharacter?.());
  const backBtn = document.createElement('button');
  backBtn.className = 'btn btn-secondary';
  backBtn.textContent = t('ui.craft.button.back');
  backBtn.addEventListener('click', () => options.onBack?.());
  buttons.append(inventoryBtn, characterBtn, backBtn);
  head.append(title, buttons);

  const moneyEl = document.createElement('p');
  moneyEl.className = 'location-meta';
  moneyEl.title = t('ui.character.money_tooltip');

  const cityError = document.createElement('p');
  cityError.className = 'craft-error';
  cityError.hidden = true;

  const errorEl = document.createElement('p');
  errorEl.className = 'inline-error';
  const messageEl = document.createElement('p');
  messageEl.className = 'location-action-message';

  const tabsEl = document.createElement('div');
  tabsEl.className = 'craft-tabs';
  tabsEl.setAttribute('role', 'tablist');
  const craftTabBtn = document.createElement('button');
  craftTabBtn.className = 'craft-tab craft-tab-craft';
  craftTabBtn.type = 'button';
  craftTabBtn.append(
    tabIcon('/assets/icons/loot/broken_gear.png'),
    tabLabel('ui.craft.tab.craft'),
  );
  craftTabBtn.addEventListener('click', () => setActiveTab('craft'));
  const upgradeTabBtn = document.createElement('button');
  upgradeTabBtn.className = 'craft-tab craft-tab-upgrades';
  upgradeTabBtn.type = 'button';
  upgradeTabBtn.append(
    tabIcon('/assets/icons/equipment/category_medium.png'),
    tabLabel('ui.craft.tab.upgrades'),
  );
  upgradeTabBtn.addEventListener('click', () => setActiveTab('upgrades'));
  tabsEl.append(craftTabBtn, upgradeTabBtn);

  const list = document.createElement('div');
  list.className = 'craft-recipes';

  wrap.append(head, tabsEl, moneyEl, cityError, errorEl, messageEl, list);
  root.replaceChildren(wrap);

  let recipes = [];
  let character = null;
  let inventory = [];
  let inCity = true;
  let busy = false;
  let activeJob = null;
  let jobTimer = null;
  let notice = '';
  let activeTab = 'craft';
  // recipeId -> { ok: true, itemId, qty } | { ok: false, error }
  const results = new Map();
  // v0.4: item definitions (id -> { icon, iconImage }) shipped with GET /api/craft,
  // so ingredient and output slots can use real sprites, not emoji only.
  const itemDefs = new Map();

  function countItem(itemId) {
    return inventory
      .filter((row) => row.itemId === itemId)
      .reduce((sum, row) => sum + row.qty, 0);
  }

  function itemDef(itemId) {
    return itemDefs.get(itemId) ?? { icon: ITEM_ICONS[itemId] ?? '❓' };
  }

  function rememberItemDefs(craftData) {
    for (const def of craftData?.items ?? []) {
      itemDefs.set(def.id, def);
    }
  }

  function renderMoney() {
    moneyEl.textContent = character
      ? `🪖 ${t('ui.character.money', { money: character.money })}`
      : '';
  }

  function stopJobTimer() {
    if (jobTimer) {
      clearInterval(jobTimer);
      jobTimer = null;
    }
  }

  function setActiveTab(tab) {
    if (activeTab === tab) return;
    activeTab = tab;
    notice = '';
    errorEl.textContent = '';
    render();
  }

  function renderTabs() {
    craftTabBtn.classList.toggle('active', activeTab === 'craft');
    upgradeTabBtn.classList.toggle('active', activeTab === 'upgrades');
    craftTabBtn.setAttribute('aria-selected', String(activeTab === 'craft'));
    upgradeTabBtn.setAttribute('aria-selected', String(activeTab === 'upgrades'));
  }

  function render() {
    stopJobTimer();
    renderMoney();
    renderTabs();
    list.className = activeTab === 'upgrades' ? 'craft-recipes craft-upgrades' : 'craft-recipes';
    list.replaceChildren();
    messageEl.textContent = notice;

    cityError.hidden = inCity;
    if (!inCity) cityError.textContent = t('ui.craft.error.not_in_city');

    if (activeTab === 'upgrades') {
      renderUpgrades();
      return;
    }

    if (activeJob) list.append(buildJobPanel());

    if (recipes.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta';
      empty.textContent = t('ui.craft.no_recipes');
      list.append(empty);
      return;
    }

    for (const recipe of recipes) {
      list.append(buildCard(recipe));
    }
  }

  function renderUpgrades() {
    const hint = document.createElement('p');
    hint.className = 'location-meta upgrade-hint';
    hint.textContent = t('ui.craft.upgrade.hint');
    list.append(hint);

    const weapons = inventory.filter(
      (entry) => entry.item?.type === 'weapon' && entry.upgradeOptions?.length,
    );
    if (weapons.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'location-meta';
      empty.textContent = t('ui.craft.upgrade.no_weapons');
      list.append(empty);
      return;
    }
    for (const entry of weapons) list.append(buildUpgradeCard(entry));
  }

  function buildUpgradeCard(entry) {
    const card = document.createElement('div');
    card.className = 'craft-card upgrade-card';

    const header = document.createElement('div');
    header.className = 'upgrade-weapon';
    const icon = itemIcon(entry.item, '❓', 'upgrade-weapon-icon item-icon');
    const name = document.createElement('h3');
    name.className = 'craft-card-name upgrade-weapon-name';
    name.textContent = t(entry.item.nameKey);
    header.append(icon, name);

    const options = document.createElement('div');
    options.className = 'upgrade-options';
    for (const option of entry.upgradeOptions) {
      options.append(buildUpgradeRow(entry, option));
    }

    card.append(header, options);
    return card;
  }

  function buildUpgradeRow(entry, option) {
    const maxed = option.level >= option.maxLevel;
    const money = character?.money ?? 0;
    const missing = Math.max(0, option.price - money);

    const row = document.createElement('div');
    row.className = 'upgrade-row';

    const info = document.createElement('div');
    info.className = 'upgrade-info';
    const name = document.createElement('span');
    name.className = 'upgrade-name';
    name.textContent = t(`ui.inventory.upgrade.${option.stat}`);
    const summary = document.createElement('span');
    summary.className = 'upgrade-summary';
    summary.textContent = maxed
      ? t('ui.craft.upgrade.summary_max', {
          level: option.level,
          max: option.maxLevel,
          current: formatUpgradeValue(option, option.level),
        })
      : t('ui.craft.upgrade.summary', {
          level: option.level,
          max: option.maxLevel,
          current: formatUpgradeValue(option, option.level),
          next: formatUpgradeValue(option, option.level + 1),
        });
    info.append(name, summary);

    if (!maxed) {
      const price = document.createElement('span');
      price.className = 'upgrade-cost';
      if (missing > 0) {
        price.classList.add('missing');
        price.textContent = t('ui.craft.upgrade.cost_missing', {
          price: option.price,
          missing,
        });
      } else {
        price.textContent = t('ui.craft.upgrade.cost', { price: option.price });
      }
      info.append(price);
    }
    row.append(info);

    if (maxed) {
      const max = document.createElement('span');
      max.className = 'upgrade-max';
      max.textContent = t('ui.craft.upgrade.max');
      row.append(max);
      return row;
    }

    const btn = document.createElement('button');
    btn.className = 'btn craft-btn upgrade-btn';
    btn.textContent = t('ui.craft.upgrade.button');
    btn.disabled = busy || !inCity || missing > 0;
    if (!inCity) btn.title = t('ui.craft.upgrade.city_only');
    else if (missing > 0) btn.title = t('ui.craft.upgrade.not_enough');
    btn.addEventListener('click', () => {
      void applyUpgrade(entry, option);
    });
    row.append(btn);
    return row;
  }

  async function applyUpgrade(entry, option) {
    if (busy) return;
    busy = true;
    errorEl.textContent = '';
    notice = '';

    let status = 0;
    let data = null;
    try {
      ({ status, data } = await upgradeItem(entry.inventoryId, option.stat));
    } catch (err) {
      console.error(err);
    }

    if (status === 200 && data) {
      character = data.character ?? character;
      inventory = data.inventory ?? inventory;
      options.onCharacterUpdated?.(character);
      notice = t('ui.craft.upgrade.done', {
        name: t(entry.item.nameKey),
        stat: t(`ui.inventory.upgrade.${option.stat}`),
        value: formatUpgradeValue(option, data.level ?? option.level + 1),
      });
    } else {
      errorEl.textContent = upgradeErrorText(data?.error);
    }
    busy = false;
    render();
  }

  function buildJobPanel() {
    const panel = document.createElement('div');
    panel.className = `craft-job${activeJob.ready ? ' ready' : ''}`;

    const title = document.createElement('h3');
    title.className = 'craft-job-title';
    title.textContent = t('ui.craft.job.title');

    const name = document.createElement('p');
    name.className = 'craft-job-name';
    name.textContent = t(activeJob.nameKey);

    const timer = document.createElement('p');
    timer.className = 'craft-job-timer';

    const claimBtn = document.createElement('button');
    claimBtn.className = 'btn craft-btn';
    claimBtn.textContent = t('ui.craft.job.claim');

    const update = () => {
      if (!panel.isConnected) {
        stopJobTimer();
        return;
      }
      const left = Math.max(0, Date.parse(activeJob.finishesAt) - Date.now());
      timer.textContent = left > 0
        ? t('ui.craft.job.remaining', { time: formatDuration(left) })
        : t('ui.craft.job.ready');
      claimBtn.disabled = busy || left > 0;
      panel.classList.toggle('ready', left === 0);
    };

    claimBtn.addEventListener('click', claim);
    panel.append(title, name, timer, claimBtn);
    update();
    if (!activeJob.ready) jobTimer = setInterval(update, 1000);
    return panel;
  }

  async function claim() {
    if (busy || !activeJob) return;
    busy = true;
    errorEl.textContent = '';
    notice = '';
    let status = 0;
    let data = null;
    try {
      ({ status, data } = await claimCraft());
    } catch (err) {
      console.error(err);
    }
    if (status === 200 && data) {
      character = data.character ?? character;
      inventory = data.inventory ?? inventory;
      options.onCharacterUpdated?.(character);
      results.set(activeJob.recipeId, {
        ok: true,
        itemId: data.output?.itemId ?? activeJob.output.itemId,
        qty: data.output?.qty ?? activeJob.output.qty,
      });
      activeJob = null;
      notice = t('ui.craft.job.claimed', {
        name: t(`item.${data.output?.itemId ?? ''}.name`),
      });
      await reloadRecipes();
    } else {
      errorEl.textContent = postErrorText(data?.error);
    }
    busy = false;
    render();
  }

  function buildCard(recipe) {
    const card = document.createElement('div');
    card.className = `craft-card${recipe.canCraft ? '' : ' disabled'}`;

    const header = document.createElement('div');
    header.className = 'craft-card-head';
    const name = document.createElement('h3');
    name.className = 'craft-card-name';
    name.textContent = t(recipe.nameKey);
    const desc = document.createElement('p');
    desc.className = 'craft-card-desc';
    desc.textContent = t(recipe.descriptionKey);
    header.append(name, desc);

    const requirements = document.createElement('div');
    requirements.className = 'craft-requirements';
    const reqLabel = document.createElement('span');
    reqLabel.className = 'craft-requirements-label';
    reqLabel.textContent = t('ui.craft.requirements');
    requirements.append(reqLabel);
    if (recipe.requirements?.level !== undefined) {
      const level = document.createElement('span');
      level.className = 'craft-requirement';
      level.textContent = t('ui.craft.req_level', { level: recipe.requirements.level });
      requirements.append(level);
    }
    if (recipe.requirements?.profession) {
      const profession = document.createElement('span');
      profession.className = 'craft-requirement';
      profession.textContent = t('ui.craft.req_profession', {
        profession: t(`profession.${recipe.requirements.profession}.name`),
      });
      requirements.append(profession);
    }
    if (recipe.craftTime > 0) {
      const time = document.createElement('span');
      time.className = 'craft-requirement';
      time.textContent = t('ui.craft.craft_time', {
        time: formatDuration(recipe.craftTime * 1000),
      });
      requirements.append(time);
    }
    if (recipe.oneShot) {
      const oneShot = document.createElement('span');
      oneShot.className = 'craft-requirement craft-one-shot';
      oneShot.textContent = t('ui.craft.one_shot');
      requirements.append(oneShot);
    }

    const inputsLabel = document.createElement('p');
    inputsLabel.className = 'craft-section-label';
    inputsLabel.textContent = t('ui.craft.inputs');
    const inputs = document.createElement('div');
    inputs.className = 'craft-inputs';
    for (const input of recipe.inputs) {
      const have = countItem(input.itemId);
      const ok = have >= input.qty;
      const row = document.createElement('div');
      row.className = `craft-input ${ok ? 'ok' : 'missing'}`;

      const icon = itemIcon(
        itemDef(input.itemId),
        '❓',
        'craft-input-icon item-icon',
      );
      const inputName = document.createElement('span');
      inputName.className = 'craft-input-name';
      inputName.textContent = itemName(input.itemId);
      const progress = document.createElement('span');
      progress.className = 'craft-input-progress';
      progress.textContent = t('ui.craft.input_progress', {
        have,
        need: input.qty,
      });
      row.append(icon, inputName, progress);
      inputs.append(row);
    }

    const outputLabel = document.createElement('p');
    outputLabel.className = 'craft-section-label';
    outputLabel.textContent = t('ui.craft.output');
    const output = document.createElement('div');
    output.className = 'craft-output';
    const outputIcon = itemIcon(
      itemDef(recipe.output.itemId),
      '❓',
      'craft-output-icon item-icon',
    );
    const outputName = document.createElement('span');
    outputName.className = 'craft-output-name';
    outputName.textContent = `${itemName(recipe.output.itemId)} ×${recipe.output.qty}`;
    output.append(outputIcon, outputName);

    const actions = document.createElement('div');
    actions.className = 'craft-actions';
    const craftBtn = document.createElement('button');
    craftBtn.className = 'btn craft-btn';
    craftBtn.textContent = t('ui.craft.button.craft');
    craftBtn.disabled = busy || !recipe.canCraft;
    if (!recipe.canCraft) craftBtn.title = craftErrorText(recipe);
    craftBtn.addEventListener('click', () => craft(recipe));

    const result = results.get(recipe.recipeId);
    const resultEl = document.createElement('p');
    if (result?.ok) {
      resultEl.className = 'craft-created';
      resultEl.textContent = t('ui.craft.created', {
        name: itemName(result.itemId),
        qty: result.qty,
      });
    } else if (result) {
      resultEl.className = 'craft-error';
      resultEl.textContent = postErrorText(result.error);
    }
    actions.append(craftBtn, resultEl);

    card.append(header, requirements, inputsLabel, inputs, outputLabel, output, actions);
    return card;
  }

  async function craft(recipe) {
    if (busy || !recipe.canCraft) return;
    busy = true;
    results.delete(recipe.recipeId);
    notice = '';
    render();

    let status = 0;
    let data = null;
    try {
      ({ status, data } = await craftItem(recipe.recipeId));
    } catch (err) {
      console.error(err);
    }

    if (status === 200 && data) {
      character = data.character ?? character;
      inventory = data.inventory ?? inventory;
      options.onCharacterUpdated?.(character);
      if (data.mode === 'job') {
        activeJob = data.job ?? null;
        notice = t('ui.craft.job.started', { name: t(recipe.nameKey) });
      } else {
        results.set(recipe.recipeId, {
          ok: true,
          itemId: data.output?.itemId ?? recipe.output.itemId,
          qty: data.output?.qty ?? recipe.output.qty,
        });
      }
      await reloadRecipes();
    } else {
      results.set(recipe.recipeId, { ok: false, error: data?.error });
      // A rejected craft means the cached list is stale: refresh ingredients.
      await reloadRecipes();
    }

    busy = false;
    render();
  }

  // Re-reads the server-owned availability, then the inventory that backs the
  // per-ingredient progress (GET /craft does not carry item counts).
  async function reloadRecipes() {
    const [craftRes, invRes] = await Promise.all([getCraft(), getInventory()]);
    if (craftRes.status === 200 && craftRes.data) {
      recipes = craftRes.data.recipes ?? [];
      activeJob = craftRes.data.activeJob ?? null;
      rememberItemDefs(craftRes.data);
    } else if (craftRes.status === 404) {
      recipes = [];
      activeJob = null;
      errorEl.textContent = t('ui.craft.error.no_character');
    }
    if (invRes.status === 200) inventory = invRes.data.items ?? [];
  }

  (async () => {
    errorEl.textContent = '';
    const [craftRes, charRes, invRes] = await Promise.all([
      getCraft(),
      getCharacter(),
      getInventory(),
    ]);

    if (charRes.status === 200) character = charRes.data.character;
    if (invRes.status === 200) inventory = invRes.data.items ?? [];

    if (character?.location_id) {
      const locRes = await getLocation(character.location_id);
      // Unknown location is treated as "not a city" so no craft is offered.
      inCity = locRes.status === 200 && locRes.data?.type === 'city';
    } else {
      inCity = false;
    }

    if (craftRes.status === 200 && craftRes.data) {
      recipes = craftRes.data.recipes ?? [];
      activeJob = craftRes.data.activeJob ?? null;
      rememberItemDefs(craftRes.data);
    } else if (craftRes.status === 404) {
      errorEl.textContent = t('ui.craft.error.no_character');
    } else {
      errorEl.textContent = t('ui.error.data');
    }

    render();
  })();
}
