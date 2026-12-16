// @vitest-environment jsdom
// v0.94: compact art-first quest log and contract board, plus the helper robot
// mechanics/hotkey guide reachable from both NPC dialog and city rail.

import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('../client/js/api.js', () => ({
  getDictionary: vi.fn(),
  getQuests: vi.fn(),
  startQuest: vi.fn(),
  claimQuest: vi.fn(),
  getContracts: vi.fn(),
  acceptContract: vi.fn(),
  claimContract: vi.fn(),
  abandonContract: vi.fn(),
  setHomeCity: vi.fn(),
  patrolCity: vi.fn(),
  getFactionState: vi.fn(),
  getLocation: vi.fn(),
  joinBattle: vi.fn(),
  attackLocationActor: vi.fn(),
  attackWorldAgent: vi.fn(),
  buyAgentTrade: vi.fn(),
  getAgentTrade: vi.fn(),
}));

import * as api from '../client/js/api.js';
import { setLang, t } from '../client/js/i18n.js';
import { renderQuests } from '../client/js/screens/quests.js';
import { renderContracts } from '../client/js/screens/contracts.js';
import {
  HELPER_HOTKEY_GROUPS,
  HELPER_MECHANICS,
  buildHelperPanel,
  helperKeyLabel,
  openHelperModal,
} from '../client/js/screens/helper.js';
import { buildCityPanel } from '../client/js/screens/city-panel.js';

const ROOT = path.resolve(__dirname, '..');
const RU = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/ru.json'), 'utf8'));
const EN = JSON.parse(readFileSync(path.join(ROOT, 'data/i18n/en.json'), 'utf8'));
const CSS = readFileSync(path.join(ROOT, 'client/css/style.css'), 'utf8');

function settle() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function sampleQuest(overrides = {}) {
  return {
    questId: 'wake_up',
    nameKey: 'quest.wake_up.name',
    descriptionKey: 'quest.wake_up.desc',
    giverNpcId: 'koval',
    giverLocationId: 'zarya',
    giverLocationNameKey: 'location.zarya.name',
    giverHere: true,
    previousQuests: [],
    requirements: { previousQuests: [] },
    status: 'available',
    progress: { 0: 1 },
    canStart: true,
    startRecipeNameKeys: [],
    objectives: [
      {
        type: 'kill',
        targetId: 'pipe_rat',
        count: 3,
        descriptionKey: 'quest.wake_up.obj.1',
        targetNameKey: 'mob.pipe_rat.name',
      },
    ],
    rewards: {
      xp: 40,
      money: 20,
      reputation: 0,
      items: [
        {
          itemId: 'bandage',
          qty: 2,
          nameKey: 'item.bandage.name',
          iconImage: '/assets/icons/loot/bandage.png',
        },
      ],
      recipeNameKeys: [],
    },
    ...overrides,
  };
}

function sampleContract(overrides = {}) {
  return {
    contractId: 'zarya_rats',
    status: 'available',
    kind: 'kill',
    nameKey: 'contract.zarya_rats.name',
    descriptionKey: 'contract.zarya_rats.desc',
    locationId: 'zarya',
    locationNameKey: 'location.zarya.name',
    targetId: 'pipe_rat',
    targetNameKey: 'mob.pipe_rat.name',
    progress: 0,
    qty: 3,
    canAccept: true,
    rewards: {
      money: 100,
      xp: 50,
      reputations: [{ factionId: 'soviet', amount: 5 }],
      items: [
        {
          itemId: 'bandage',
          qty: 2,
          nameKey: 'item.bandage.name',
          iconImage: '/assets/icons/loot/bandage.png',
        },
      ],
    },
    ...overrides,
  };
}

function cityLoc() {
  return {
    id: 'zarya',
    type: 'city',
    nameKey: 'location.zarya.name',
    isCurrent: true,
    city: {
      prosperity: 55,
      crime: 20,
      baseline: 50,
      homeCity: false,
      canPatrol: true,
      contribution: { points: 12, soldValue: 340, crimeWins: 1 },
      history: [],
      unlocked: [],
      nextUnlock: null,
    },
  };
}

beforeAll(async () => {
  api.getDictionary.mockResolvedValue(RU);
  await setLang('ru');
});

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = '<div id="root"></div>';
});

afterEach(() => {
  document.querySelectorAll('.helper-overlay, .npc-dialog-overlay').forEach((node) => {
    node.remove();
  });
});

describe('v0.94 compact quest log', () => {
  it('renders compact cards with category art, giver portrait, reward icons and tooltips', async () => {
    api.getQuests.mockResolvedValue({
      status: 200,
      data: { available: [sampleQuest()], active: [], completed: [] },
    });
    const root = document.getElementById('root');
    renderQuests(root, {});
    await settle();

    expect(root.querySelector('.quests-title-art')?.getAttribute('src')).toBe(
      '/assets/icons/ui/guide/quest_story.png',
    );
    expect(root.querySelector('.quests-subtitle')?.textContent).toBe(
      t('ui.quests.subtitle'),
    );
    const card = root.querySelector('.quest-card');
    expect(card.querySelector('.quest-card-art')?.getAttribute('src')).toBe(
      '/assets/icons/ui/guide/quest_prologue.png',
    );
    expect(card.querySelector('.quest-card-art')?.getAttribute('title')).toBe(
      t('ui.quest.kind_hint.prologue'),
    );
    expect(card.querySelector('.quest-desc')?.getAttribute('title')).toContain(
      t('quest.wake_up.desc'),
    );
    expect(card.querySelector('.quest-giver-portrait')?.getAttribute('src')).toBe(
      '/assets/npcs/koval.png',
    );
    expect(card.querySelector('.quest-objective-icon')?.getAttribute('src')).toBe(
      '/assets/mobs/pipe_rat.png',
    );
    expect(card.querySelector('.quest-reward-item .quest-reward-icon')?.getAttribute('src')).toBe(
      '/assets/icons/loot/bandage.png',
    );
    expect(card.querySelector('.quest-reward-item')?.getAttribute('title')).toContain(
      t('item.bandage.name'),
    );
  });

  it('pins the compact window layout without the heavy outer panel padding', () => {
    expect(CSS).toMatch(/body:has\(\.quests-screen\) #screen-root[\s\S]*?padding: 0;[\s\S]*?border-image: none;/);
    expect(CSS).toMatch(/body:has\(\.quests-screen\) \.right-rail[\s\S]*?display: none;/);
    expect(CSS).toMatch(/body \.quests-screen \.quests-list \{[\s\S]*?grid-template-columns: repeat\(auto-fill, minmax\(440px, 1fr\)\);/);
    expect(CSS).toMatch(/body \.quests-screen \.btn,[\s\S]*?border-image: none;/);
    expect(CSS).toMatch(/\.quest-rewards-body \{[\s\S]*?clip: rect\(0 0 0 0\);/);
  });
});

describe('v0.94 compact contract board', () => {
  it('renders art and reward chips for each contract kind without panel padding', async () => {
    api.getContracts.mockResolvedValue({
      status: 200,
      data: {
        character: { id: 1 },
        locationId: 'zarya',
        contracts: [
          sampleContract(),
          sampleContract({
            contractId: 'zarya_caravan_pepel',
            kind: 'deliver',
            nameKey: 'contract.zarya_caravan_pepel.name',
            descriptionKey: 'contract.zarya_caravan_pepel.desc',
            targetId: 'scrap_metal',
            destinationId: 'pepel',
            destinationNameKey: 'location.pepel.name',
            cargo: { itemId: 'scrap_metal', qty: 4 },
          }),
          sampleContract({
            contractId: 'repair_soviet',
            kind: 'deliver',
            repairTargetId: 'repair_robot',
            repairFactionId: 'soviet',
            factionId: 'soviet',
            nameKey: 'contract.repair_soviet.name',
            descriptionKey: 'contract.repair_soviet.desc',
          }),
          sampleContract({
            contractId: 'medic_master_bandage_run',
            kind: 'deliver',
            nameKey: 'contract.medic_master_bandage_run.name',
            descriptionKey: 'contract.medic_master_bandage_run.desc',
            professionId: 'medic',
            professionRankTitleKey: 'profession.rank.1',
          }),
        ],
      },
    });
    const root = document.getElementById('root');
    renderContracts(root, {});
    await settle();

    const cards = [...root.querySelectorAll('.contract-card')];
    expect(cards).toHaveLength(4);
    for (const card of cards) expect(card.classList.contains('panel')).toBe(false);

    expect(root.querySelector('.contracts-title-art')?.getAttribute('src')).toBe(
      '/assets/icons/ui/city/contracts.png',
    );
    expect(cards[0].dataset.contractKind).toBe('kill');
    expect(cards[0].querySelector('.contract-card-art')?.getAttribute('src')).toBe(
      '/assets/icons/ui/guide/contract_kill.png',
    );
    expect(cards[1].dataset.contractKind).toBe('caravan');
    expect(cards[1].querySelector('.contract-card-art')?.getAttribute('src')).toBe(
      '/assets/icons/ui/guide/contract_caravan.png',
    );
    expect(cards[2].dataset.contractKind).toBe('repair');
    expect(cards[2].querySelector('.contract-card-art')?.getAttribute('src')).toBe(
      '/assets/icons/ui/guide/contract_repair.png',
    );
    expect(cards[2].querySelector('.contract-repair-art')?.getAttribute('src')).toBe(
      '/assets/repair/repair_robot.png',
    );
    expect(cards[3].dataset.contractKind).toBe('deliver');
    expect(cards[3].querySelector('.contract-card-art')?.getAttribute('src')).toBe(
      '/assets/icons/ui/guide/contract_cargo.png',
    );

    const kill = cards[0];
    expect(kill.querySelector('.contract-kind')?.textContent).toBe(
      t('ui.contract.kind.kill'),
    );
    expect(kill.querySelector('.contract-desc')?.getAttribute('title')).toContain(
      t('contract.zarya_rats.desc'),
    );
    expect(kill.querySelector('.contract-route')?.getAttribute('title')).toContain(
      t('location.zarya.name'),
    );
    expect(kill.querySelector('.contract-reward-item .contract-chip-icon')?.getAttribute('src')).toBe(
      '/assets/icons/loot/bandage.png',
    );
    expect(kill.querySelector('.contract-reward')?.getAttribute('title')).toContain(
      t('ui.contract.reward.money', { n: 100 }),
    );
    expect(cards[2].querySelector('.contract-reason')).toBeNull();
    expect(cards[3].querySelector('.contract-tag-icon')?.getAttribute('src')).toBe(
      '/assets/icons/professions/medic.png',
    );
  });

  it('pins the compact bounded contract window styles', () => {
    expect(CSS).toMatch(/body:has\(\.contracts-screen\) #screen-root[\s\S]*?padding: 0;[\s\S]*?border-image: none;/);
    expect(CSS).toMatch(/body \.contracts-screen \.contract-list\.compact-window \{[\s\S]*?grid-template-columns: repeat\(auto-fill, minmax\(440px, 1fr\)\);/);
    expect(CSS).toMatch(/body \.contracts-screen \.contract-card \{[\s\S]*?grid-template-columns: 44px minmax\(0, 1fr\);/);
    expect(CSS).toMatch(/\.contract-reward-list \{[\s\S]*?display: flex;/);
  });
});

describe('v0.94 helper robot guide', () => {
  it('has matching RU/EN content for every mechanic and hotkey row', () => {
    const keys = [];
    for (const section of HELPER_MECHANICS) {
      keys.push(section.titleKey, section.descKey, ...section.pointKeys);
    }
    for (const group of HELPER_HOTKEY_GROUPS) {
      keys.push(group.titleKey);
      for (const row of group.rows) {
        keys.push(row.descKey);
        for (const token of row.keys) {
          if (token.startsWith('@')) keys.push(token.slice(1));
        }
      }
    }
    keys.push('ui.helper.title', 'ui.helper.subtitle', 'ui.helper.hint');
    for (const key of keys) {
      expect(RU[key], `ru ${key}`).toBeTruthy();
      expect(EN[key], `en ${key}`).toBeTruthy();
    }
  });

  it('renders mechanics cards and switches to the hotkeys tab', () => {
    const panel = buildHelperPanel();
    document.body.append(panel);
    expect(panel.querySelector('.helper-robot-art')?.getAttribute('src')).toBe(
      '/assets/helper/helper_robot.png',
    );
    expect(panel.querySelector('.helper-title-icon')?.getAttribute('src')).toBe(
      '/assets/icons/ui/guide/helper_robot.png',
    );
    expect(panel.querySelectorAll('.helper-mech-card')).toHaveLength(
      HELPER_MECHANICS.length,
    );
    expect(panel.querySelector('.helper-mech-icon')?.getAttribute('src')).toBe(
      '/assets/icons/ui/guide/mech_combat.png',
    );
    expect(panel.querySelector('.helper-mech-icon')?.getAttribute('title')).toContain(
      t('ui.helper.mech.combat.title'),
    );

    panel.querySelector('.helper-tab[data-tab="hotkeys"]').click();
    expect(panel.querySelector('.helper-mech-card')).toBeNull();
    expect(panel.querySelectorAll('.helper-hotkey-group')).toHaveLength(
      HELPER_HOTKEY_GROUPS.length,
    );
    const labels = [...panel.querySelectorAll('.helper-key')].map((node) => node.textContent);
    for (const expected of ['M', 'I', 'Esc', 'W', 'A', 'D', 'X', 'E', 'R', '1', '6', 'U', 'Backspace', 'Delete']) {
      expect(labels, expected).toContain(expected);
    }
    expect(helperKeyLabel('@ui.helper.key.lmb')).toBe(t('ui.helper.key.lmb'));
    expect(panel.querySelector('.helper-hotkey-row')?.getAttribute('title')).toBe(
      t('ui.helper.hotkeys.map'),
    );
  });

  it('opens and closes the helper modal', () => {
    const close = openHelperModal();
    const overlay = document.querySelector('.helper-overlay');
    expect(overlay).toBeTruthy();
    expect(overlay.querySelector('.helper-dialog[role="dialog"] .helper-panel')).toBeTruthy();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('.helper-overlay')).toBeNull();
    close();
  });

  it('opens the same helper from the city rail card and keeps the robot dialog helper-only', () => {
    const panel = buildCityPanel(cityLoc(), { onBattle: vi.fn() });
    document.body.append(panel);
    const helperBtn = panel.querySelector('.city-helper-btn');
    expect(helperBtn).toBeTruthy();
    expect(helperBtn.getAttribute('title')).toBe(t('ui.helper.open_tooltip'));
    expect(helperBtn.querySelector('img')?.getAttribute('src')).toBe(
      '/assets/icons/ui/city/city_robot.png',
    );
    helperBtn.click();
    expect(document.querySelector('.helper-overlay .helper-panel')).toBeTruthy();

    const locationSource = readFileSync(
      path.join(ROOT, 'client/js/screens/location.js'),
      'utf8',
    );
    expect(locationSource).toContain('buildHelperPanel');
    expect(locationSource).not.toContain('buildCityPanel');
    expect(locationSource).not.toContain("headerIcon: 'city_robot'");
  });
});
