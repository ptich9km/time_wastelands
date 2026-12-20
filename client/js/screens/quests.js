// v0.2-C1b: quest log screen — tabs by status, objective progress,
// take/claim actions. Data comes from GET /api/quests; starting and claiming
// re-render from the server reply.

import { getQuests, startQuest, claimQuest, abandonQuest } from '../api.js';
import { t } from '../i18n.js';
import { itemIcon, npcPortrait, spriteIcon } from '../icons.js';


/**
 * @typedef {'available' | 'active' | 'completed' | 'turned_in'} QuestStatus
 */

/**
 * @typedef {object} QuestRequirements
 * @property {number} [level]
 * @property {string[]} [previousQuests]
 */

/**
 * @typedef {object} QuestObjective
 * @property {string} type
 * @property {string} targetId
 * @property {number} count
 * @property {string} descriptionKey
 * @property {string} [targetNameKey]
 * @property {string} [targetLocationId]
 * @property {string} [targetLocationNameKey]
 * @property {string} [targetIconImage]
 * @property {boolean} [targetHere]
 */

/**
 * @typedef {object} QuestRewardItem
 * @property {string} itemId
 * @property {number} qty
 * @property {string} [nameKey]
 * @property {string} [icon]
 * @property {string} [iconImage]
 */

/**
 * @typedef {object} QuestRewards
 * @property {number} [xp]
 * @property {number} [money]
 * @property {number} [reputation]
 * @property {QuestRewardItem[]} [items]
 * @property {string[]} [recipeNameKeys]
 */

/**
 * @typedef {object} QuestChoiceOption
 * @property {string} id
 * @property {string} nameKey
 * @property {string} descriptionKey
 * @property {string[]} [recipeIds]
 * @property {string[]} [recipeNameKeys]
 */

/**
 * @typedef {object} QuestChoice
 * @property {string} nameKey
 * @property {string} [descriptionKey]
 * @property {QuestChoiceOption[]} options
 */

/**
 * @typedef {object} QuestEntry
 * @property {string} questId
 * @property {string} nameKey
 * @property {string} descriptionKey
 * @property {string} giverNpcId
 * @property {string} [giverLocationId]
 * @property {string} [giverLocationNameKey]
 * @property {boolean} [giverHere]
 * @property {string} [factionId]
 * @property {string} [reputationFactionId]
 * @property {string[]} [previousQuests]
 * @property {QuestRequirements} [requirements]
 * @property {QuestStatus} status
 * @property {Record<number, number>} [progress]
 * @property {boolean} [canStart]
 * @property {string} [reason]
 * @property {string[]} [startRecipeNameKeys]
 * @property {string} [chosenChoiceId]
 * @property {QuestChoice} [choice]
 * @property {QuestObjective[]} [objectives]
 * @property {QuestRewards} [rewards]
 */

/**
 * @typedef {object} QuestGroups
 * @property {QuestEntry[]} available
 * @property {QuestEntry[]} active
 * @property {QuestEntry[]} completed
 * @property {QuestEntry[]} turned_in
 */

/**
 * @typedef {object} QuestChainInfo
 * @property {string} rootId
 * @property {string} rootNameKey
 * @property {number} step
 * @property {boolean} isChain
 */

/**
 * @typedef {object} QuestSortOptions
 * @property {string} [tab]
 * @property {Set<string> | string[]} [nextQuestIds]
 * @property {Map<string, QuestChainInfo> | null} [chainInfo]
 */

/**
 * @typedef {object} QuestCardHandlers
 * @property {(questId: string, btn: HTMLButtonElement, choiceId?: string) => void} onStart
 * @property {(questId: string, btn: HTMLButtonElement) => void} onClaim
 * @property {(questId: string, btn: HTMLButtonElement) => void} [onAbandon]
 * @property {(locationId: string) => void} [onShowOnMap]
 */

/**
 * @typedef {object} QuestViewState
 * @property {QuestEntry[]} [available]
 * @property {QuestEntry[]} [active]
 * @property {QuestEntry[]} [completed]
 * @property {QuestEntry[]} [turned_in]
 */

/**
 * @typedef {object} QuestsOptions
 * @property {() => void} [onBack]
 * @property {(character: any) => void} [onCharacterUpdated]
 * @property {() => void} [onQuestsChanged]
 * @property {string} [focusQuestId]
 * @property {(locationId: string) => void} [onShowOnMap]
 * @property {{ tab?: string, filter?: string }} [initialState]
 * @property {(patch: { tab?: string, filter?: string }) => void} [onStateChange]
 */

/** @type {QuestStatus[]} */
const TABS = ['available', 'active', 'completed', 'turned_in'];
const KNOWN_ERRORS = [
  'not_found',
  'already_taken',
  'requirements',
  'not_completed',
  'level',
  'previous',
  'already_completed',
  'faction',
  'choice_required',
  'invalid_choice',
  'inventory_full',
  'needs_backpack',
  'unavailable',
  'already_turned_in',
  'not_abandonable',
];

// v0.21: one shared quest taxonomy for the log, the right-rail tracker and the
// NPC dialog. Keeping it here prevents the three lists from drifting apart.
const PROLOGUE_QUESTS = new Set(['wake_up', 'arena_trial', 'workshop_basics']);
const PROFESSION_QUESTS = new Set([
  'workshop_weapon',
  'workshop_armor',
  'workshop_backpack',
]);
const STORY_QUESTS = new Set([
  'wake_up',
  'arena_trial',
  'strange_spores',
  'institute_9_scout',
  'spore_priest_hunt',
  'truth_of_silent_hour',
  'miner_charm',
  'rat_elder_hunt',
  'psi_awakening',
  'faction_intro_soviet',
  'faction_intro_usa',
  'faction_intro_europe',
  'faction_intro_china',
  'faction_oath_soviet',
  'faction_oath_usa',
  'faction_oath_europe',
  'faction_oath_china',
]);

/**
 * Story/profession classification used by the tracker and the badge.
 * @param {QuestEntry} quest
 * @returns {'story' | 'profession' | null}
 */
export function questKind(quest) {
  if (quest.factionId || quest.reputationFactionId || STORY_QUESTS.has(quest.questId)) {
    return 'story';
  }
  if (PROFESSION_QUESTS.has(quest.questId)) return 'profession';
  return null;
}

/**
 * 0 prologue, 1 story/workshop, 2 faction, 3 side job.
 * Faction wins over the story set so a faction chain sorts with its own group.
 */
/**
 * @param {QuestEntry} quest
 * @returns {number}
 */
export function questCategory(quest) {
  if (PROLOGUE_QUESTS.has(quest.questId)) return 0;
  if (quest.factionId || quest.reputationFactionId) return 2;
  if (STORY_QUESTS.has(quest.questId) || PROFESSION_QUESTS.has(quest.questId)) return 1;
  return 3;
}

/**
 * @param {QuestEntry} quest
 * @returns {string}
 */
export function questKindKey(quest) {
  const category = questCategory(quest);
  if (category === 0) return 'ui.quest.kind.prologue';
  if (category === 2) return 'ui.quest.kind.faction';
  if (category === 3) return 'ui.quest.kind.side';
  return questKind(quest) === 'profession'
    ? 'ui.quest.kind.profession'
    : 'ui.quest.kind.story';
}

/**
 * @param {QuestEntry} quest
 * @returns {number}
 */
export function questLevel(quest) {
  const level = Number(quest.requirements?.level);
  return Number.isFinite(level) && level > 0 ? level : 1;
}

/**
 * True when the giver or one of the objectives is in the player's location.
 * @param {QuestEntry} quest
 * @returns {boolean}
 */
export function isQuestLocal(quest) {
  if (quest.giverHere) return true;
  return (quest.objectives ?? []).some((objective) => objective.targetHere);
}

/**
 * @param {QuestEntry} quest
 * @returns {number}
 */
function questProgressRatio(quest) {
  const objectives = quest.objectives ?? [];
  let current = 0;
  let total = 0;
  objectives.forEach((objective, index) => {
    current += Math.min(quest.progress?.[index] ?? 0, objective.count);
    total += objective.count;
  });
  return total > 0 ? current / total : 0;
}

/**
 * The only quest sort used by the log and the tracker.
 * Available: next chain step -> takeable -> here -> category -> level -> chain step -> name.
 * Active: here -> category -> closest to completion -> level -> name.
 */
/**
 * @param {QuestEntry[]} entries
 * @param {QuestSortOptions} [options]
 * @returns {QuestEntry[]}
 */
export function sortQuests(entries, options = {}) {
  const tab = options.tab ?? 'available';
  const nextIds = options.nextQuestIds instanceof Set
    ? options.nextQuestIds
    : new Set(options.nextQuestIds ?? []);
  const chainInfo = options.chainInfo ?? null;
  return [...entries].sort((a, b) => {
    const nextA = nextIds.has(a.questId);
    const nextB = nextIds.has(b.questId);
    if (nextA !== nextB) return nextA ? -1 : 1;
    if (tab === 'available' && Boolean(a.canStart) !== Boolean(b.canStart)) {
      return a.canStart ? -1 : 1;
    }
    const localA = isQuestLocal(a) ? 0 : 1;
    const localB = isQuestLocal(b) ? 0 : 1;
    if (localA !== localB) return localA - localB;
    const category = questCategory(a) - questCategory(b);
    if (category !== 0) return category;
    if (tab === 'active') {
      const progress = questProgressRatio(b) - questProgressRatio(a);
      if (progress !== 0) return progress;
    }
    const level = questLevel(a) - questLevel(b);
    if (level !== 0) return level;
    const chainA = chainInfo?.get(a.questId);
    const chainB = chainInfo?.get(b.questId);
    if (chainA && chainB && chainA.step !== chainB.step) {
      return chainA.step - chainB.step;
    }
    return t(a.nameKey).localeCompare(t(b.nameKey));
  });
}

/**
 * NPC dialog order: claim first, then takeable offers, active and locked.
 * @param {QuestEntry} a
 * @param {QuestEntry} b
 * @returns {number}
 */
export function compareNpcQuests(a, b) {
  const statusRank = { completed: 0, available: 1, active: 2, turned_in: 3 };
  const rank = (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9);
  if (rank !== 0) return rank;
  if (a.status === 'available' && Boolean(a.canStart) !== Boolean(b.canStart)) {
    return a.canStart ? -1 : 1;
  }
  const category = questCategory(a) - questCategory(b);
  if (category !== 0) return category;
  const level = questLevel(a) - questLevel(b);
  if (level !== 0) return level;
  return t(a.nameKey).localeCompare(t(b.nameKey));
}

/**
 * The API groups completed and turned_in together; the log keeps them apart.
 * @param {{ available?: QuestEntry[], active?: QuestEntry[], completed?: QuestEntry[] } | null | undefined} data
 * @returns {QuestGroups}
 */
export function splitQuestGroups(data) {
  const completed = data?.completed ?? [];
  return {
    available: data?.available ?? [],
    active: data?.active ?? [],
    completed: completed.filter((quest) => quest.status === 'completed'),
    turned_in: completed.filter((quest) => quest.status === 'turned_in'),
  };
}

/**
 * @param {QuestViewState | null} state
 * @returns {QuestEntry[]}
 */
function allEntries(state) {
  if (!state) return [];
  return [
    ...(state.available ?? []),
    ...(state.active ?? []),
    ...(state.completed ?? []),
    ...(state.turned_in ?? []),
  ];
}

/**
 * Root of a previousQuests chain, plus the 1-based step and root name.
 * @param {QuestEntry} quest
 * @param {QuestEntry[]} allQuests
 * @returns {QuestChainInfo}
 */
export function questChainInfo(quest, allQuests) {
  const byId = new Map(allQuests.map((entry) => [entry.questId, entry]));
  let current = quest;
  let step = 1;
  const seen = new Set();
  while (current?.previousQuests?.length && !seen.has(current.questId)) {
    seen.add(current.questId);
    const previous = byId.get(current.previousQuests[0]);
    if (!previous) break;
    current = previous;
    step += 1;
  }
  return {
    rootId: current?.questId ?? quest.questId,
    rootNameKey: current?.nameKey ?? quest.nameKey,
    step,
    isChain: step > 1,
  };
}

/**
 * All available quests whose prerequisite is the given quest.
 * @param {string} questId
 * @param {QuestViewState | null} state
 * @returns {QuestEntry[]}
 */
export function nextQuestsInChain(questId, state) {
  return allEntries(state).filter(
    (entry) =>
      entry.status === 'available' &&
      (entry.previousQuests ?? []).includes(questId),
  );
}

/**
 * First available quest whose prerequisite is the given quest.
 * @param {string} questId
 * @param {QuestViewState | null} state
 * @returns {QuestEntry | null}
 */
export function nextQuestInChain(questId, state) {
  return nextQuestsInChain(questId, state)[0] ?? null;
}

/**
 * @param {string | null | undefined} code
 * @returns {string}
 */
export function questErrorText(code) {
  return code && KNOWN_ERRORS.includes(code)
    ? t(`ui.quest.error.${code}`)
    : t('ui.error.data');
}

/**
 * A concrete lock reason: "need level 4", "complete X", "faction Y".
 * The old generic "requirements" line told the player nothing actionable.
 */
/**
 * @param {QuestEntry} quest
 * @param {QuestEntry[]} [allQuests]
 * @returns {string}
 */
export function questLockedText(quest, allQuests = []) {
  if (quest.reason === 'level') {
    const level = quest.requirements?.level;
    return level
      ? t('ui.quest.locked_level', { level })
      : t('ui.quest.error.level');
  }
  if (quest.reason === 'previous') {
    const names = (quest.previousQuests ?? [])
      .map((id) => allQuests.find((entry) => entry.questId === id))
      .filter((entry) => entry !== undefined)
      .map((entry) => t(entry.nameKey));
    return names.length > 0
      ? t('ui.quest.locked_previous', { quests: names.join(', ') })
      : t('ui.quest.error.previous');
  }
  if (quest.reason === 'faction') {
    const faction = quest.factionId ?? quest.reputationFactionId;
    return faction
      ? t('ui.quest.locked_faction', { faction: t(`faction.${faction}.name`) })
      : t('ui.quest.error.faction');
  }
  return questErrorText(quest.reason);
}

/**
 * Progress of the first objective; every current quest has exactly one.
 * @param {QuestEntry} quest
 * @returns {{ current: number, total: number }}
 */
export function questProgress(quest) {
  const objective = quest.objectives?.[0];
  if (!objective) return { current: 0, total: 0 };
  const current = Math.min(quest.progress?.[0] ?? 0, objective.count);
  return { current, total: objective.count };
}

/**
 * @param {QuestRewardItem} item
 * @returns {string}
 */
function itemLabel(item) {
  const key = item.nameKey ?? `item.${item.itemId}.name`;
  const name = t(key);
  const label = name.startsWith('[missing:') ? item.itemId : name;
  return `${label} ×${item.qty}`;
}

/**
 * Category art key used by the card icon and the tooltip.
 * @param {QuestEntry} quest
 * @returns {'prologue' | 'story' | 'profession' | 'faction' | 'side'}
 */
function questArtKey(quest) {
  const category = questCategory(quest);
  if (category === 0) return 'prologue';
  if (category === 2) return 'faction';
  if (category === 3) return 'side';
  return questKind(quest) === 'profession' ? 'profession' : 'story';
}

/**
 * @param {string} name
 * @param {string} className
 * @param {string} fallback
 * @returns {HTMLElement}
 */
function guideArt(name, className, fallback) {
  return spriteIcon([`/assets/icons/ui/guide/${name}.png`], fallback, className);
}

/**
 * @param {QuestObjective} objective
 * @returns {HTMLElement}
 */
export function objectiveIcon(objective) {
  if (objective.type === 'talk') {
    return npcPortrait(objective.targetId, '💬', 'quest-objective-icon');
  }
  if (objective.type === 'explore') {
    return spriteIcon(['/assets/icons/ui/nav_map.png'], '🗺', 'quest-objective-icon');
  }
  if (objective.type === 'kill') {
    return spriteIcon(
      [`/assets/mobs/${objective.targetId}.png`],
      '⚔',
      'quest-objective-icon',
    );
  }
  if (objective.type === 'fetch' && objective.targetIconImage) {
    return spriteIcon([objective.targetIconImage], '📦', 'quest-objective-icon');
  }
  if (objective.type === 'join_faction') {
    return spriteIcon(
      [`/assets/icons/factions/${objective.targetId}.png`],
      '🏳',
      'quest-objective-icon',
    );
  }
  return guideArt('quest_side', 'quest-objective-icon', '•');
}

/**
 * @param {string} className
 * @param {string} iconPath
 * @param {string} fallback
 * @param {string} text
 * @param {string} [tooltip]
 * @returns {HTMLElement}
 */
function rewardChip(className, iconPath, fallback, text, tooltip) {
  const chip = document.createElement('span');
  chip.className = `quest-reward-chip ${className}`;
  chip.append(
    spriteIcon([iconPath], fallback, 'quest-reward-icon'),
    document.createTextNode(text),
  );
  if (tooltip) chip.title = tooltip;
  return chip;
}

/**
 * @param {QuestRewards | null | undefined} rewards
 * @returns {string}
 */
export function rewardsText(rewards) {
  if (!rewards) return '';
  const parts = [];
  if (rewards.xp) parts.push(t('ui.quest.reward.xp', { xp: rewards.xp }));
  if (rewards.money) parts.push(t('ui.quest.reward.money', { money: rewards.money }));
  if (rewards.reputation) parts.push(t('ui.quest.reward.reputation', { rep: rewards.reputation }));
  if (Array.isArray(rewards.items) && rewards.items.length > 0) {
    parts.push(
      t('ui.quest.reward.items', {
        items: rewards.items.map(itemLabel).join(', '),
      }),
    );
  }
  // v0.26: recipe rewards (names arrive as i18n keys from the API).
  if (Array.isArray(rewards.recipeNameKeys) && rewards.recipeNameKeys.length > 0) {
    parts.push(
      t('ui.quest.reward.recipes', {
        recipes: rewards.recipeNameKeys.map((key) => t(key)).join(', '),
      }),
    );
  }
  return parts.join(' · ');
}

/**
 * @param {QuestEntry} quest
 * @returns {HTMLElement}
 */
function buildRewards(quest) {
  const rewardsEl = document.createElement('div');
  rewardsEl.className = 'quest-rewards';

  const title = document.createElement('span');
  title.className = 'quest-rewards-title';
  title.textContent = t('ui.quest.reward_title');
  rewardsEl.append(title);

  const chips = document.createElement('div');
  chips.className = 'quest-rewards-list';
  const rewards = quest.rewards;
  if (rewards) {
    if (rewards.xp) {
      chips.append(
        rewardChip(
          'quest-reward-xp',
          '/assets/icons/ui/nav_quests.png',
          '✦',
          t('ui.quest.reward.xp', { xp: rewards.xp }),
        ),
      );
    }
    if (rewards.money) {
      chips.append(
        rewardChip(
          'quest-reward-money',
          '/assets/icons/ui/stat_money.png',
          '◎',
          t('ui.quest.reward.money', { money: rewards.money }),
        ),
      );
    }
    if (rewards.reputation) {
      chips.append(
        rewardChip(
          'quest-reward-reputation',
          '/assets/icons/ui/nav_faction.png',
          '⚑',
          t('ui.quest.reward.reputation', { rep: rewards.reputation }),
        ),
      );
    }
    for (const item of rewards.items ?? []) {
      const label = itemLabel(item);
      const chip = document.createElement('span');
      chip.className = 'quest-reward-chip quest-reward-item';
      chip.title = label;
      chip.append(
        itemIcon(item, '📦', 'quest-reward-icon'),
        document.createTextNode(label),
      );
      chips.append(chip);
    }
    if (Array.isArray(rewards.recipeNameKeys) && rewards.recipeNameKeys.length > 0) {
      const recipeText = t('ui.quest.reward.recipes', {
        recipes: rewards.recipeNameKeys.map((key) => t(key)).join(', '),
      });
      chips.append(
        rewardChip(
          'quest-reward-recipes',
          '/assets/icons/ui/guide/quest_profession.png',
          '📘',
          recipeText,
          recipeText,
        ),
      );
    }
  }
  if (chips.children.length > 0) rewardsEl.append(chips);

  const text = rewardsText(quest.rewards);
  if (text) {
    const body = document.createElement('span');
    body.className = 'quest-rewards-body';
    body.textContent = text;
    rewardsEl.append(body);
  }
  return rewardsEl;
}

/**
 * @param {QuestEntry} quest
 * @returns {HTMLElement}
 */
function buildObjectives(quest) {
  const list = document.createElement('div');
  list.className = 'quest-objectives';

  (quest.objectives ?? []).forEach((objective, index) => {
    const current = Math.min(quest.progress?.[index] ?? 0, objective.count);
    const row = document.createElement('div');
    row.className = 'quest-objective';
    if (current >= objective.count) row.classList.add('done');
    row.title = t(objective.descriptionKey);
    row.dataset.objectiveType = objective.type;

    const body = document.createElement('div');
    body.className = 'quest-objective-body';
    const text = document.createElement('span');
    text.className = 'quest-objective-text';
    text.textContent = t(objective.descriptionKey);
    body.append(text);

    if (objective.targetNameKey) {
      const target = document.createElement('span');
      target.className = 'quest-objective-target';
      let detail = t('ui.quest.target_name', {
        name: t(objective.targetNameKey),
      });
      if (
        objective.targetLocationNameKey &&
        objective.targetLocationNameKey !== objective.targetNameKey
      ) {
        detail += ` · ${t('ui.quest.target_location', {
          location: t(objective.targetLocationNameKey),
        })}`;
      }
      if (objective.targetHere) detail += ` · ${t('ui.quest.target_here')}`;
      target.textContent = detail;
      target.title = detail;
      body.append(target);
    }

    const progress = document.createElement('span');
    progress.className = 'quest-objective-progress';
    progress.textContent = t('ui.quest.objective_progress', {
      current,
      total: objective.count,
    });
    progress.title = progress.textContent;

    row.append(objectiveIcon(objective), body, progress);
    list.append(row);
  });
  return list;
}

// v0.26: branching quest choice. The selected card is passed back to the take
// handler; a taken quest shows the pick it was started with.
/**
 * @param {QuestEntry} quest
 * @param {{ id: string | null }} state
 * @param {() => void} [onChange]
 * @returns {HTMLElement}
 */
function buildChoice(quest, state, onChange) {
  const choice = /** @type {QuestChoice} */ (quest.choice);
  const wrap = document.createElement('div');
  wrap.className = 'quest-choice';
  const title = document.createElement('span');
  title.className = 'quest-choice-title';
  title.textContent = t(choice.nameKey);
  const hint = document.createElement('span');
  hint.className = 'quest-choice-hint';
  hint.textContent = t(choice.descriptionKey ?? 'ui.quest.choice.hint');
  wrap.append(title, hint);

  const options = document.createElement('div');
  options.className = 'quest-choice-options';
  const locked = quest.status !== 'available';
  for (const option of choice.options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'quest-choice-option';
    btn.dataset.optionId = option.id;
    const active = locked && quest.chosenChoiceId === option.id;
    btn.classList.toggle('selected', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.disabled = locked;

    const name = document.createElement('span');
    name.className = 'quest-choice-name';
    name.textContent = t(option.nameKey);
    const desc = document.createElement('span');
    desc.className = 'quest-choice-desc';
    desc.textContent = t(option.descriptionKey);
    btn.append(name, desc);
    if (Array.isArray(option.recipeNameKeys) && option.recipeNameKeys.length > 0) {
      const recipes = document.createElement('span');
      recipes.className = 'quest-choice-recipes';
      recipes.textContent = t('ui.quest.choice.recipes', {
        recipes: option.recipeNameKeys.map((key) => t(key)).join(', '),
      });
      btn.append(recipes);
    }

    if (!locked) {
      btn.addEventListener('click', () => {
        state.id = option.id;
        for (const other of options.querySelectorAll('.quest-choice-option')) {
          const selected = other === btn;
          other.classList.toggle('selected', selected);
          other.setAttribute('aria-pressed', String(selected));
        }
        onChange?.();
      });
    }
    options.append(btn);
  }
  wrap.append(options);
  return wrap;
}

/**
 * @param {QuestEntry} quest
 * @param {QuestCardHandlers} handlers
 * @param {QuestChainInfo | null} [chain]
 * @param {boolean} [isNext]
 * @param {QuestEntry[]} [allQuests]
 * @returns {HTMLElement}
 */
function buildCard(quest, handlers, chain = null, isNext = false, allQuests = []) {
  const card = document.createElement('div');
  card.className = `quest-card ${quest.status}${isNext ? ' chain-next' : ''}`;
  card.dataset.questId = quest.questId;
  card.dataset.questKind = questArtKey(quest);
  card.tabIndex = -1;

  const artKey = questArtKey(quest);
  const art = guideArt(`quest_${artKey}`, 'quest-card-art', '📜');
  art.title = t(`ui.quest.kind_hint.${artKey}`);
  art.setAttribute('aria-hidden', 'true');

  const body = document.createElement('div');
  body.className = 'quest-card-body';

  const head = document.createElement('div');
  head.className = 'quest-card-head';

  const status = document.createElement('span');
  status.className = `quest-status ${quest.status}`;
  status.textContent = t(`ui.quest.status.${quest.status}`);
  status.title = t(`ui.quest.status.${quest.status}`);

  const name = document.createElement('h3');
  name.className = 'quest-name';
  name.textContent = t(quest.nameKey);
  name.title = t(quest.nameKey);

  const kind = document.createElement('span');
  kind.className = `quest-kind kind-${questCategory(quest)}`;
  kind.textContent = t(questKindKey(quest));
  kind.title = t(`ui.quest.kind_hint.${artKey}`);

  const giver = document.createElement('span');
  giver.className = 'quest-giver';
  let giverText = `👤 ${t(`npc.${quest.giverNpcId}.name`)}`;
  if (quest.giverHere) {
    giverText += ` · ${t('ui.quest.target_here')}`;
  } else if (quest.giverLocationNameKey) {
    giverText += ` · ${t(quest.giverLocationNameKey)}`;
  }
  giver.title = giverText;
  giver.append(
    npcPortrait(quest.giverNpcId, '👤', 'quest-giver-portrait'),
    document.createTextNode(giverText),
  );

  head.append(status, name, kind);
  if (chain?.isChain) {
    const chainEl = document.createElement('span');
    chainEl.className = 'quest-chain';
    chainEl.textContent = t('ui.quest.chain', {
      name: t(chain.rootNameKey),
      step: chain.step,
    });
    chainEl.title = chainEl.textContent;
    head.append(chainEl);
  }
  head.append(giver);

  const desc = document.createElement('p');
  desc.className = 'quest-desc';
  desc.textContent = t(quest.descriptionKey);
  desc.title = t(quest.descriptionKey);

  body.append(head, desc);

  // v0.26: recipes the trainer hands over as soon as the quest is accepted.
  if (
    quest.status === 'available' &&
    Array.isArray(quest.startRecipeNameKeys) &&
    quest.startRecipeNameKeys.length > 0
  ) {
    const granted = document.createElement('p');
    granted.className = 'quest-granted-recipes';
    granted.textContent = t('ui.quest.start_recipes', {
      recipes: quest.startRecipeNameKeys.map((key) => t(key)).join(', '),
    });
    granted.title = granted.textContent;
    body.append(granted);
  }

  const choiceState = { id: null };
  /** @type {HTMLButtonElement | null} */
  let takeBtn = null;
  const syncTake = () => {
    if (!takeBtn) return;
    const ready = !quest.choice || Boolean(choiceState.id);
    takeBtn.disabled = !ready;
    takeBtn.title = ready ? '' : t('ui.quest.choice.required');
  };

  if (quest.choice) body.append(buildChoice(quest, choiceState, syncTake));

  const objectivesEl = buildObjectives(quest);
  const rewardsEl = buildRewards(quest);
  body.append(objectivesEl, rewardsEl);

  const actions = document.createElement('div');
  actions.className = 'quest-actions';

  const mapTarget = (quest.objectives ?? []).find(
    (objective) => objective.targetLocationId,
  )?.targetLocationId;
  const onShowOnMap = handlers.onShowOnMap;
  if (mapTarget && onShowOnMap) {
    const mapBtn = document.createElement('button');
    mapBtn.className = 'btn btn-secondary quest-map';
    mapBtn.textContent = t('ui.quest.show_on_map');
    mapBtn.title = t('ui.quest.show_on_map');
    mapBtn.addEventListener('click', () => onShowOnMap(mapTarget));
    actions.append(mapBtn);
  }

  if (quest.status === 'available') {
    if (quest.canStart) {
      const take = document.createElement('button');
      takeBtn = take;
      take.className = 'btn quest-take';
      take.textContent = t('ui.quest.take');
      take.title = t('ui.quest.take');
      take.addEventListener('click', () =>
        handlers.onStart(quest.questId, take, choiceState.id ?? undefined),
      );
      syncTake();
      actions.append(take);
    } else {
      const locked = document.createElement('span');
      locked.className = 'quest-locked';
      locked.textContent = `${t('ui.quest.locked')} — ${questLockedText(quest, allQuests)}`;
      locked.title = questLockedText(quest, allQuests);
      actions.append(locked);
    }
  } else if (quest.status === 'completed') {
    const claimBtn = document.createElement('button');
    claimBtn.className = 'btn quest-claim';
    claimBtn.textContent = t('ui.quest.claim');
    claimBtn.title = t('ui.quest.claim');
    claimBtn.addEventListener('click', () => handlers.onClaim(quest.questId, claimBtn));
    actions.append(claimBtn);
  }
  const hasPermanentGrant =
    Boolean(quest.choice) || (quest.startRecipeNameKeys?.length ?? 0) > 0;
  if (
    (quest.status === 'active' || quest.status === 'completed') &&
    handlers.onAbandon &&
    !hasPermanentGrant
  ) {
    const abandonBtn = document.createElement('button');
    abandonBtn.type = 'button';
    abandonBtn.className = 'btn btn-secondary quest-abandon';
    abandonBtn.textContent = t('ui.quest.abandon');
    abandonBtn.title = t('ui.quest.abandon_hint');
    let confirming = false;
    abandonBtn.addEventListener('click', () => {
      if (!confirming) {
        confirming = true;
        abandonBtn.textContent = t('ui.quest.abandon_confirm');
        return;
      }
      handlers.onAbandon?.(quest.questId, abandonBtn);
    });
    actions.append(abandonBtn);
  }

  if (actions.children.length > 0) body.append(actions);
  card.append(art, body);
  return card;
}

/**
 * options: { onBack(), onCharacterUpdated(character), focusQuestId,
 * onShowOnMap(locationId), initialState, onStateChange(patch) } — focusQuestId
 * comes from a quest-tracker click and opens the matching tab, highlights the
 * card and scrolls to it once.
 * @param {HTMLElement} root
 * @param {QuestsOptions} [options]
 */
export function renderQuests(root, options = {}) {
  const initial = options.initialState ?? {};
  const wrap = document.createElement('div');
  wrap.className = 'quests-screen';

  const header = document.createElement('div');
  header.className = 'quests-header';
  const heading = document.createElement('div');
  heading.className = 'quests-heading';
  const titleArt = guideArt('quest_story', 'quests-title-art', '📜');
  titleArt.title = t('ui.quests.subtitle');
  const headingText = document.createElement('div');
  headingText.className = 'quests-heading-text';
  const title = document.createElement('h2');
  title.className = 'quests-title';
  title.textContent = t('ui.quests.title');
  const subtitle = document.createElement('p');
  subtitle.className = 'quests-subtitle';
  subtitle.textContent = t('ui.quests.subtitle');
  headingText.append(title, subtitle);
  heading.append(titleArt, headingText);

  const buttons = document.createElement('div');
  buttons.className = 'screen-buttons';
  const backBtn = document.createElement('button');
  backBtn.className = 'btn btn-secondary';
  backBtn.textContent = t('ui.quest.button.back');
  backBtn.addEventListener('click', () => options.onBack?.());
  buttons.append(backBtn);
  header.append(heading, buttons);

  const tabsEl = document.createElement('div');
  tabsEl.className = 'quests-tabs';
  tabsEl.setAttribute('role', 'tablist');
  tabsEl.setAttribute('aria-label', t('ui.quests.title'));

  const filterEl = document.createElement('div');
  filterEl.className = 'quests-filter';
  filterEl.setAttribute('role', 'group');

  const countEl = document.createElement('p');
  countEl.className = 'quests-count';
  countEl.hidden = true;

  const messageEl = document.createElement('p');
  messageEl.className = 'quests-message';

  const listEl = document.createElement('div');
  listEl.className = 'quests-list';
  listEl.id = 'quests-list';
  listEl.setAttribute('role', 'tabpanel');

  wrap.append(header, tabsEl, filterEl, countEl, messageEl, listEl);
  root.replaceChildren(wrap);

  /** @type {QuestGroups | null} */
  let state = null;
  const initialTab = /** @type {QuestStatus | undefined} */ (initial.tab);
  let activeTab = initialTab && TABS.includes(initialTab) ? initialTab : 'available';
  // v0.8: by default the quest log shows only offers the character can take.
  // The filter can also show locked offers or everything.
  const initialFilter = /** @type {string | undefined} */ (initial.filter);
  let availableFilter = ['can', 'cannot', 'all'].includes(initialFilter ?? '')
    ? initialFilter
    : 'can';
  // v0.8: after turning in a chain step, jump to the available tab and pin every
  // newly opened step to the top so the player never has to hunt through the
  // list. Some chains open several parallel steps (the workshop branch).
  let nextQuestIds = new Set();
  let focusQuestId = options.focusQuestId ?? null;

  function persistView() {
    options.onStateChange?.({ tab: activeTab, filter: availableFilter });
  }

  // One-shot focus: select the tab that owns the quest, then highlight and
  // scroll to its card. Later renders (start/claim) must not jump again.
  function applyFocus() {
    if (!focusQuestId) return;
    const targetId = focusQuestId;
    focusQuestId = null;
    const cards = /** @type {HTMLElement[]} */ ([
      ...listEl.querySelectorAll('.quest-card'),
    ]);
    const card = cards.find((node) => node.dataset.questId === targetId);
    if (!card) return;
    card.classList.add('quest-focus');
    card.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    card.focus({ preventScroll: true });
    setTimeout(() => card.classList.remove('quest-focus'), 3200);
  }

  function renderFilters() {
    filterEl.replaceChildren();
    filterEl.hidden = activeTab !== 'available';
    if (filterEl.hidden) return;
    const available = state?.available ?? [];
    /** @type {Record<string, number>} */
    const counts = {
      can: available.filter((quest) => quest.canStart).length,
      cannot: available.filter((quest) => !quest.canStart).length,
      all: available.length,
    };
    for (const [value, key] of [
      ['can', 'ui.quests.filter.can'],
      ['cannot', 'ui.quests.filter.cannot'],
      ['all', 'ui.quests.filter.all'],
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-secondary quests-filter-btn';
      btn.dataset.filter = value;
      if (value === availableFilter) btn.classList.add('active');
      btn.textContent = `${t(key)} (${counts[value]})`;
      btn.setAttribute('aria-pressed', String(value === availableFilter));
      btn.addEventListener('click', () => {
        availableFilter = value;
        renderFilters();
        renderList();
        persistView();
      });
      filterEl.append(btn);
    }
  }

  function renderTabs() {
    tabsEl.replaceChildren();
    for (const tab of TABS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-secondary quests-tab';
      btn.dataset.tab = tab;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-controls', 'quests-list');
      btn.setAttribute('aria-selected', String(tab === activeTab));
      btn.tabIndex = tab === activeTab ? 0 : -1;
      if (tab === activeTab) btn.classList.add('active');
      const count = state?.[tab]?.length ?? 0;
      btn.textContent = `${t(`ui.quests.tab.${tab}`)} (${count})`;
      btn.addEventListener('click', () => {
        activeTab = tab;
        renderTabs();
        renderList();
        persistView();
      });
      tabsEl.append(btn);
    }
    renderFilters();
  }

  tabsEl.addEventListener('keydown', (event) => {
    if (!(event instanceof KeyboardEvent)) return;
    const current = TABS.indexOf(activeTab);
    let next = current;
    if (event.key === 'ArrowRight') next = (current + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    else return;
    event.preventDefault();
    activeTab = TABS[next];
    renderTabs();
    renderList();
    persistView();
    const nextTab = /** @type {HTMLElement | null} */ (
      tabsEl.querySelector(`[data-tab="${activeTab}"]`)
    );
    nextTab?.focus();
  });

  function renderList() {
    listEl.replaceChildren();
    let entries = [...(state?.[activeTab] ?? [])];
    if (activeTab === 'available') {
      if (availableFilter === 'can') {
        entries = entries.filter((quest) => quest.canStart);
      } else if (availableFilter === 'cannot') {
        entries = entries.filter((quest) => !quest.canStart);
      }
    }
    const all = allEntries(state);
    const chainInfo = new Map(
      entries.map((quest) => [quest.questId, questChainInfo(quest, all)]),
    );
    entries = sortQuests(entries, {
      tab: activeTab,
      nextQuestIds,
      chainInfo,
    });

    const total = state?.[activeTab]?.length ?? 0;
    countEl.hidden = activeTab !== 'available' || !state;
    if (!countEl.hidden) {
      countEl.textContent = t('ui.quests.count', {
        shown: entries.length,
        total,
      });
    }

    const nextQuests = all.filter((quest) => nextQuestIds.has(quest.questId));
    if (nextQuests.length > 0 && activeTab === 'available') {
      const banner = document.createElement('div');
      banner.className = 'quest-chain-banner';
      banner.textContent = t('ui.quest.chain_next', {
        name: nextQuests.map((quest) => t(quest.nameKey)).join(', '),
      });
      listEl.append(banner);
    }

    if (entries.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'quests-empty';
      const available = state?.available ?? [];
      let emptyKey = 'ui.quests.empty';
      if (activeTab === 'available') {
        const can = available.filter((quest) => quest.canStart).length;
        const cannot = available.length - can;
        if (availableFilter === 'can' && cannot > 0) emptyKey = 'ui.quests.empty.can';
        else if (availableFilter === 'cannot' && can > 0) emptyKey = 'ui.quests.empty.cannot';
      }
      empty.textContent = t(emptyKey);
      listEl.append(empty);
      return;
    }
    for (const quest of entries) {
      listEl.append(
        buildCard(
          quest,
          { onStart: start, onClaim: claim, onAbandon: abandon, onShowOnMap: options.onShowOnMap },
          chainInfo.get(quest.questId),
          nextQuestIds.has(quest.questId),
          all,
        ),
      );
    }
  }

  async function reload() {
    const { status, data } = await getQuests();
    if (status !== 200) {
      messageEl.textContent = t('ui.error.data');
      return false;
    }
    state = splitQuestGroups(data);
    return true;
  }

  /**
   * @param {string} questId
   * @param {HTMLButtonElement} btn
   * @param {string} [choiceId]
   */
  async function start(questId, btn, choiceId) {
    messageEl.textContent = '';
    btn.disabled = true;
    const res = await startQuest(questId, choiceId);
    if (res.status === 200) {
      state = splitQuestGroups(res.data);
      activeTab = 'active';
      nextQuestIds = new Set();
      renderTabs();
      renderList();
      persistView();
      options.onQuestsChanged?.();
      return;
    }
    btn.disabled = false;
    messageEl.textContent = questErrorText(res.data?.error);
  }

  /**
   * @param {string} questId
   * @param {HTMLButtonElement} btn
   */
  async function claim(questId, btn) {
    messageEl.textContent = '';
    btn.disabled = true;
    const res = await claimQuest(questId);
    if (res.status === 200) {
      options.onCharacterUpdated?.(res.data.character);
      messageEl.textContent = `${t('ui.quest.claimed')} ${rewardsText(res.data.rewards)}`;
      if (res.data.city?.points > 0) {
        messageEl.textContent += ` · ${t('ui.city.gain_short', {
          points: res.data.city.points,
          prosperity: res.data.city.prosperity,
        })}`;
      }
      await reload();
      const next = nextQuestsInChain(questId, state);
      nextQuestIds = new Set(next.map((quest) => quest.questId));
      if (next.length > 0 && next.every((quest) => !quest.canStart) && availableFilter === 'can') {
        availableFilter = 'all';
      }
      activeTab = next.length > 0 ? 'available' : 'turned_in';
      renderTabs();
      renderList();
      persistView();
      options.onQuestsChanged?.();
      return;
    }
    btn.disabled = false;
    messageEl.textContent = questErrorText(res.data?.error);
  }

  /**
   * @param {string} questId
   * @param {HTMLButtonElement} btn
   */
  async function abandon(questId, btn) {
    messageEl.textContent = '';
    btn.disabled = true;
    const res = await abandonQuest(questId);
    if (res.status === 200) {
      state = splitQuestGroups(res.data);
      renderTabs();
      renderList();
      persistView();
      options.onQuestsChanged?.();
      return;
    }
    btn.disabled = false;
    messageEl.textContent = questErrorText(res.data?.error);
  }

  renderTabs();
  (async () => {
    if (await reload()) {
      const focused = focusQuestId
        ? allEntries(state).find((entry) => entry.questId === focusQuestId)
        : null;
      if (focused) {
        if (focused.status === 'available') {
          activeTab = 'available';
          if (!focused.canStart) availableFilter = 'all';
        } else if (focused.status === 'active') {
          activeTab = 'active';
        } else if (focused.status === 'completed') {
          activeTab = 'completed';
        } else if (focused.status === 'turned_in') {
          activeTab = 'turned_in';
        }
      }
      renderTabs();
      renderList();
      persistView();
      applyFocus();
    }
  })();
}
