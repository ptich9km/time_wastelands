// v0.2-C1b: quest tracker widget for the location and map screens.
// Shows up to three active / ready-to-turn-in quests; hidden when empty.

import { getQuests } from '../api.js';
import { t } from '../i18n.js';
import { ensureRightRail } from './right-rail.js';
import { questProgress, splitQuestGroups } from './quests.js';

const MAX_ITEMS = 3;

let trackerEl = null;
let generation = 0;

export function removeQuestTracker() {
  generation += 1;
  trackerEl?.remove();
  trackerEl = null;
}

function buildItem(quest, onOpen) {
  const row = document.createElement('button');
  const ready = quest.status === 'completed';
  row.className = `quest-tracker-item${ready ? ' ready' : ''}`;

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
  row.textContent = `${ready ? '✅' : '📜'} ${text}`;
  row.addEventListener('click', onOpen);
  return row;
}

// options: { onOpen() } — clicking a row opens the quest log.
export async function renderQuestTracker(options = {}) {
  removeQuestTracker();
  const mine = generation;

  const { status, data } = await getQuests();
  if (mine !== generation || status !== 200 || !data) return;

  const groups = splitQuestGroups(data);
  const entries = [...groups.completed, ...groups.active].slice(0, MAX_ITEMS);
  if (entries.length === 0) return;

  const el = document.createElement('div');
  el.className = 'quest-tracker';
  const title = document.createElement('p');
  title.className = 'quest-tracker-title';
  title.textContent = t('ui.quests.title');
  el.append(title);

  const onOpen = () => options.onOpen?.();
  for (const quest of entries) el.append(buildItem(quest, onOpen));

  trackerEl = el;
  ensureRightRail().quest.replaceChildren(el);
}
