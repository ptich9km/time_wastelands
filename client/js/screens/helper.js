// v0.94: city helper robot guide. The robot is the in-world reference for game
// mechanics and hotkeys; the same panel opens from its NPC dialog and from the
// compact helper button in the city rail card.

import { t } from '../i18n.js';
import { spriteIcon } from '../icons.js';

/** Runtime art for the helper panel. */
export const HELPER_ART = {
  robot: '/assets/helper/helper_robot.png',
  icon: '/assets/icons/ui/guide/helper_robot.png',
};

const GUIDE_ICON_DIR = '/assets/icons/ui/guide';

/**
 * @typedef {object} HelperMechanic
 * @property {string} id
 * @property {string} icon
 * @property {string} titleKey
 * @property {string} descKey
 * @property {string[]} pointKeys
 */

/** @type {HelperMechanic[]} */
export const HELPER_MECHANICS = [
  {
    id: 'combat',
    icon: 'mech_combat',
    titleKey: 'ui.helper.mech.combat.title',
    descKey: 'ui.helper.mech.combat.desc',
    pointKeys: [
      'ui.helper.mech.combat.p1',
      'ui.helper.mech.combat.p2',
      'ui.helper.mech.combat.p3',
      'ui.helper.mech.combat.p4',
      'ui.helper.mech.combat.p5',
    ],
  },
  {
    id: 'survival',
    icon: 'mech_survival',
    titleKey: 'ui.helper.mech.survival.title',
    descKey: 'ui.helper.mech.survival.desc',
    pointKeys: [
      'ui.helper.mech.survival.p1',
      'ui.helper.mech.survival.p2',
      'ui.helper.mech.survival.p3',
      'ui.helper.mech.survival.p4',
      'ui.helper.mech.survival.p5',
    ],
  },
  {
    id: 'city',
    icon: 'mech_city',
    titleKey: 'ui.helper.mech.city.title',
    descKey: 'ui.helper.mech.city.desc',
    pointKeys: [
      'ui.helper.mech.city.p1',
      'ui.helper.mech.city.p2',
      'ui.helper.mech.city.p3',
      'ui.helper.mech.city.p4',
      'ui.helper.mech.city.p5',
    ],
  },
  {
    id: 'craft',
    icon: 'mech_craft',
    titleKey: 'ui.helper.mech.craft.title',
    descKey: 'ui.helper.mech.craft.desc',
    pointKeys: [
      'ui.helper.mech.craft.p1',
      'ui.helper.mech.craft.p2',
      'ui.helper.mech.craft.p3',
      'ui.helper.mech.craft.p4',
      'ui.helper.mech.craft.p5',
    ],
  },
  {
    id: 'inventory',
    icon: 'mech_inventory',
    titleKey: 'ui.helper.mech.inventory.title',
    descKey: 'ui.helper.mech.inventory.desc',
    pointKeys: [
      'ui.helper.mech.inventory.p1',
      'ui.helper.mech.inventory.p2',
      'ui.helper.mech.inventory.p3',
      'ui.helper.mech.inventory.p4',
      'ui.helper.mech.inventory.p5',
    ],
  },
  {
    id: 'travel',
    icon: 'mech_travel',
    titleKey: 'ui.helper.mech.travel.title',
    descKey: 'ui.helper.mech.travel.desc',
    pointKeys: [
      'ui.helper.mech.travel.p1',
      'ui.helper.mech.travel.p2',
      'ui.helper.mech.travel.p3',
      'ui.helper.mech.travel.p4',
      'ui.helper.mech.travel.p5',
    ],
  },
  {
    id: 'quests',
    icon: 'quest_story',
    titleKey: 'ui.helper.mech.quests.title',
    descKey: 'ui.helper.mech.quests.desc',
    pointKeys: [
      'ui.helper.mech.quests.p1',
      'ui.helper.mech.quests.p2',
      'ui.helper.mech.quests.p3',
      'ui.helper.mech.quests.p4',
      'ui.helper.mech.quests.p5',
    ],
  },
  {
    id: 'factions',
    icon: 'quest_faction',
    titleKey: 'ui.helper.mech.factions.title',
    descKey: 'ui.helper.mech.factions.desc',
    pointKeys: [
      'ui.helper.mech.factions.p1',
      'ui.helper.mech.factions.p2',
      'ui.helper.mech.factions.p3',
      'ui.helper.mech.factions.p4',
      'ui.helper.mech.factions.p5',
    ],
  },
];

/**
 * @typedef {object} HelperHotkeyRow
 * @property {string[]} keys Tokens starting with `@` are i18n keys.
 * @property {string} descKey
 */

/**
 * @typedef {object} HelperHotkeyGroup
 * @property {string} id
 * @property {string} titleKey
 * @property {HelperHotkeyRow[]} rows
 */

/** @type {HelperHotkeyGroup[]} */
export const HELPER_HOTKEY_GROUPS = [
  {
    id: 'global',
    titleKey: 'ui.helper.hotkeys.group.global',
    rows: [
      { keys: ['M'], descKey: 'ui.helper.hotkeys.map' },
      { keys: ['I'], descKey: 'ui.helper.hotkeys.inventory' },
      { keys: ['←', '→', 'Home', 'End'], descKey: 'ui.helper.hotkeys.tabs' },
      { keys: ['Esc'], descKey: 'ui.helper.hotkeys.close' },
    ],
  },
  {
    id: 'battle',
    titleKey: 'ui.helper.hotkeys.group.battle',
    rows: [
      { keys: ['W', 'A', 'D', 'X'], descKey: 'ui.helper.hotkeys.aim' },
      { keys: ['@ui.helper.key.lmb'], descKey: 'ui.helper.hotkeys.battle_click' },
      { keys: ['Ctrl', '+', '@ui.helper.key.lmb'], descKey: 'ui.helper.hotkeys.ground' },
      { keys: ['E', 'E'], descKey: 'ui.helper.hotkeys.end_turn' },
      { keys: ['R'], descKey: 'ui.helper.hotkeys.reload' },
      { keys: ['1', '…', '6'], descKey: 'ui.helper.hotkeys.quickbar' },
      { keys: ['Esc'], descKey: 'ui.helper.hotkeys.cancel_mode' },
    ],
  },
  {
    id: 'tactical',
    titleKey: 'ui.helper.hotkeys.group.tactical',
    rows: [
      { keys: ['@ui.helper.key.tactical'], descKey: 'ui.helper.hotkeys.tactical_mode' },
      { keys: ['U', 'Backspace'], descKey: 'ui.helper.hotkeys.plan_remove' },
      { keys: ['Delete'], descKey: 'ui.helper.hotkeys.plan_clear' },
      { keys: ['@ui.helper.key.drag'], descKey: 'ui.helper.hotkeys.pan' },
      { keys: ['@ui.helper.key.wheel'], descKey: 'ui.helper.hotkeys.wheel' },
      { keys: ['@ui.helper.key.hover'], descKey: 'ui.helper.hotkeys.hover' },
    ],
  },
];

/**
 * @param {string} token
 * @returns {string}
 */
export function helperKeyLabel(token) {
  return token.startsWith('@') ? t(token.slice(1)) : token;
}

/**
 * @param {string} name
 * @param {string} [className]
 * @returns {HTMLElement}
 */
function guideIcon(name, className = 'helper-icon') {
  return spriteIcon([`${GUIDE_ICON_DIR}/${name}.png`], '⚙', className);
}

/**
 * @param {string} text
 * @param {string} [className]
 * @returns {HTMLButtonElement}
 */
function tabButton(text, className) {
  const btn = document.createElement('button');
  btn.type = 'button';
  if (className) btn.className = className;
  btn.textContent = text;
  return btn;
}

/**
 * Renders the mechanics/hotkeys reference panel. It is reused inside the robot
 * NPC dialog and inside the right-rail helper modal.
 * @param {{ activeTab?: 'mechanics' | 'hotkeys', onTabChange?: (tab: 'mechanics' | 'hotkeys') => void }} [options]
 * @returns {HTMLElement}
 */
export function buildHelperPanel(options = {}) {
  const root = document.createElement('section');
  root.className = 'helper-panel';
  let activeTab = options.activeTab === 'hotkeys' ? 'hotkeys' : 'mechanics';

  const header = document.createElement('div');
  header.className = 'helper-header';
  const art = spriteIcon([HELPER_ART.robot], '🤖', 'helper-robot-art');
  art.setAttribute('alt', t('npc.robot_helper.name'));
  if (art instanceof HTMLImageElement) {
    art.loading = 'lazy';
    art.decoding = 'async';
  }
  const intro = document.createElement('div');
  intro.className = 'helper-intro';
  const title = document.createElement('h4');
  title.className = 'helper-title';
  const titleIcon = guideIcon('helper_robot', 'helper-title-icon');
  title.append(titleIcon, document.createTextNode(t('ui.helper.title')));
  const subtitle = document.createElement('p');
  subtitle.className = 'helper-subtitle';
  subtitle.textContent = t('ui.helper.subtitle');
  const hint = document.createElement('p');
  hint.className = 'helper-hint';
  hint.textContent = t('ui.helper.hint');
  intro.append(title, subtitle, hint);
  header.append(art, intro);
  root.append(header);

  const tabs = document.createElement('div');
  tabs.className = 'helper-tabs';
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', t('ui.helper.title'));
  const body = document.createElement('div');
  body.className = 'helper-body';

  const tabDefs = [
    { id: 'mechanics', labelKey: 'ui.helper.tab.mechanics', icon: 'mech_craft' },
    { id: 'hotkeys', labelKey: 'ui.helper.tab.hotkeys', icon: 'mech_hotkeys' },
  ];

  /** @param {'mechanics' | 'hotkeys'} next */
  function selectTab(next) {
    activeTab = next;
    options.onTabChange?.(next);
    paintTabs();
    paintBody();
  }

  function paintTabs() {
    tabs.replaceChildren();
    for (const def of tabDefs) {
      const btn = tabButton('', 'helper-tab btn btn-secondary');
      btn.dataset.tab = def.id;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(def.id === activeTab));
      const active = def.id === activeTab;
      btn.classList.toggle('active', active);
      btn.classList.toggle('btn-secondary', !active);
      btn.append(
        guideIcon(def.icon, 'helper-tab-icon'),
        document.createTextNode(t(def.labelKey)),
      );
      btn.addEventListener('click', () => {
        if (activeTab === def.id) return;
        selectTab(/** @type {'mechanics' | 'hotkeys'} */ (def.id));
      });
      tabs.append(btn);
    }
  }

  function mechanicsBody() {
    const grid = document.createElement('div');
    grid.className = 'helper-mechanics';
    for (const section of HELPER_MECHANICS) {
      const card = document.createElement('article');
      card.className = 'helper-mech-card';
      card.dataset.mechanic = section.id;
      const icon = guideIcon(section.icon, 'helper-mech-icon');
      icon.title = `${t(section.titleKey)} — ${t(section.descKey)}`;
      const content = document.createElement('div');
      content.className = 'helper-mech-content';
      const name = document.createElement('h5');
      name.className = 'helper-mech-title';
      name.textContent = t(section.titleKey);
      name.title = t(section.titleKey);
      const desc = document.createElement('p');
      desc.className = 'helper-mech-desc';
      desc.textContent = t(section.descKey);
      const list = document.createElement('ul');
      list.className = 'helper-mech-points';
      for (const pointKey of section.pointKeys) {
        const li = document.createElement('li');
        li.textContent = t(pointKey);
        list.append(li);
      }
      content.append(name, desc, list);
      card.append(icon, content);
      grid.append(card);
    }
    return grid;
  }

  function hotkeysBody() {
    const wrap = document.createElement('div');
    wrap.className = 'helper-hotkeys';
    for (const group of HELPER_HOTKEY_GROUPS) {
      const block = document.createElement('div');
      block.className = 'helper-hotkey-group';
      block.dataset.group = group.id;
      const heading = document.createElement('h5');
      heading.className = 'helper-hotkey-title';
      heading.textContent = t(group.titleKey);
      const rows = document.createElement('div');
      rows.className = 'helper-hotkey-rows';
      for (const row of group.rows) {
        const line = document.createElement('div');
        line.className = 'helper-hotkey-row';
        line.title = t(row.descKey);
        const keys = document.createElement('span');
        keys.className = 'helper-hotkey-keys';
        row.keys.forEach((token, index) => {
          const label = helperKeyLabel(token);
          if (label === '+' || label === '…') {
            keys.append(document.createTextNode(` ${label} `));
            return;
          }
          const kbd = document.createElement('kbd');
          kbd.className = 'helper-key';
          kbd.textContent = label;
          keys.append(kbd);
          const next = row.keys[index + 1];
          if (next && next !== '+' && next !== '…') {
            keys.append(document.createTextNode(' / '));
          }
        });
        const desc = document.createElement('span');
        desc.className = 'helper-hotkey-desc';
        desc.textContent = t(row.descKey);
        line.append(keys, desc);
        rows.append(line);
      }
      block.append(heading, rows);
      wrap.append(block);
    }
    return wrap;
  }

  function paintBody() {
    body.replaceChildren(activeTab === 'hotkeys' ? hotkeysBody() : mechanicsBody());
  }

  root.append(tabs, body);
  paintTabs();
  paintBody();
  return root;
}

/**
 * Opens the helper guide as a modal. Used by the city rail helper button.
 * @param {{ activeTab?: 'mechanics' | 'hotkeys' }} [options]
 * @returns {() => void} closes the modal
 */
export function openHelperModal(options = {}) {
  const overlay = document.createElement('div');
  overlay.className = 'npc-dialog-overlay helper-overlay';
  const dialog = document.createElement('div');
  dialog.className = 'npc-dialog helper-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', t('ui.helper.title'));

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn btn-secondary helper-close';
  close.textContent = t('ui.helper.close');
  const remove = () => {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
  };
  /** @param {KeyboardEvent} event */
  const onKey = (event) => {
    if (event.key === 'Escape') remove();
  };
  close.addEventListener('click', remove);
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) remove();
  });
  document.addEventListener('keydown', onKey);

  const panel = buildHelperPanel(options);
  dialog.append(close, panel);
  overlay.append(dialog);
  document.body.append(overlay);
  return remove;
}
