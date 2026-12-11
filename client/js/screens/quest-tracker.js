// v0.2-C1b: quest tracker widget for the location and map screens.
// v0.8: it is now a persistent right-rail panel. Story and profession quests
// are pinned above the repeatable jobs; the whole list scrolls.

import { getQuests } from '../api.js';
import { t } from '../i18n.js';
import { ensureRightRail } from './right-rail.js';
import { questKind, questProgress, splitQuestGroups } from './quests.js';

/** @type {HTMLElement | null} */
let trackerEl = null;
let generation = 0;

export function removeQuestTracker() {
  generation += 1;
  trackerEl?.remove();
  trackerEl = null;
}

/**
 * @param {import('./quests.js').QuestEntry} quest
 * @returns {number}
 */
function kindRank(quest) {
  const kind = questKind(quest);
  return kind === 'story' ? 0 : kind === 'profession' ? 1 : 2;
}

/**
 * @param {import('./quests.js').QuestEntry} quest
 * @param {(questId: string) => void} onOpen
 * @returns {HTMLButtonElement}
 */
function buildItem(quest, onOpen) {
  const row = document.createElement('button');
  const ready = quest.status === 'completed';
  const kind = questKind(quest);
  row.className = `quest-tracker-item${ready ? ' ready' : ''}${
    kind ? ` priority-${kind}` : ''
  }`;
  if (kind) {
    row.title = t(`ui.quest.kind.${kind}`);
    row.dataset.kind = kind;
  }

  let text;
  if (ready) {
    text = t('ui.quest.tracker_ready', { name: t(quest.nameKey) });
  } else {
    const { current, total } = questProgress(quest);
    text = t('ui.quest.tracker', {
      name: t(quest.nameKey),
      current,
      total,
    });
  }
  const marker = kind === 'story' ? '🎭' : kind === 'profession' ? '🛠' : ready ? '✅' : '📜';
  const label = document.createElement('span');
  label.textContent = `${marker} ${text}`;
  row.append(label);
  const first = quest.objectives?.[0];
  if (!ready && first?.targetNameKey) {
    const target = document.createElement('span');
    target.className = 'quest-tracker-target';
    let detail = t('ui.quest.target_name', { name: t(first.targetNameKey) });
    if (
      first.targetLocationNameKey &&
      first.targetLocationNameKey !== first.targetNameKey
    ) {
      detail += ` · ${t('ui.quest.target_location', {
        location: t(first.targetLocationNameKey),
      })}`;
    }
    if (first.targetHere) detail += ` · ${t('ui.quest.target_here')}`;
    target.textContent = detail;
    row.append(target);
  }
  row.addEventListener('click', () => onOpen(quest.questId));
  return row;
}

/**
 * options: { onOpen(questId) } — clicking a row opens the quest log and focuses
 * the matching card, so the player does not have to hunt through the list.
 * @param {{ onOpen?: (questId: string) => void }} [options]
 */
export async function renderQuestTracker(options = {}) {
  const mine = ++generation;

  const { status, data } = await getQuests();
  if (mine !== generation || status !== 200 || !data) return;

  const groups = splitQuestGroups(data);
  const entries = [...groups.completed, ...groups.active].sort((a, b) => {
    const ready = Number(b.status === 'completed') - Number(a.status === 'completed');
    if (ready !== 0) return ready;
    const here =
      Number((b.objectives ?? []).some((objective) => objective.targetHere)) -
      Number((a.objectives ?? []).some((objective) => objective.targetHere));
    if (here !== 0) return here;
    const rank = kindRank(a) - kindRank(b);
    if (rank !== 0) return rank;
    return t(a.nameKey).localeCompare(t(b.nameKey));
  });

  // Reuse the connected widget so navigating between menus does not make the
  // quest panel blink out while the request is in flight.
  const el = trackerEl?.isConnected ? trackerEl : document.createElement('div');
  el.className = 'quest-tracker';
  el.replaceChildren();
  const title = document.createElement('p');
  title.className = 'quest-tracker-title';
  title.textContent = t('ui.quests.title');
  el.append(title);

  /** @param {string} questId */
  const onOpen = (questId) => options.onOpen?.(questId);
  if (entries.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'quest-tracker-empty';
    empty.textContent = t('ui.quest.tracker_empty');
    el.append(empty);
  } else {
    for (const quest of entries) el.append(buildItem(quest, onOpen));
  }

  trackerEl = el;
  const slot = ensureRightRail().quest;
  if (el.parentElement !== slot) slot.replaceChildren(el);
}
