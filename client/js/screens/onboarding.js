// v1.08: first-steps guidance for a freshly created character. The prologue
// quest `wake_up` is a talk to Koval in Zarya; until it is turned in, the
// interface highlights the Location nav button and Koval on the city scene.

/**
 * @param {any} questsData
 * @returns {boolean}
 */
export function wakeUpTurnedIn(questsData) {
  const completed = /** @type {Array<{ questId?: string, status?: string }>} */ (
    questsData?.completed ?? []
  );
  return completed.some(
    (quest) => quest.questId === 'wake_up' && quest.status === 'turned_in',
  );
}

/**
 * @param {any} character
 * @param {any} questsData
 * @returns {boolean}
 */
export function shouldShowStartOnboarding(character, questsData) {
  if (!character || character.level > 1) return false;
  return !wakeUpTurnedIn(questsData);
}

/**
 * @param {string} id
 * @returns {HTMLElement | null}
 */
export function buildOnboardingCallout(id) {
  const box = document.createElement('div');
  box.className = 'onboarding-callout';
  box.dataset.onboarding = id;
  box.hidden = true;
  const title = document.createElement('p');
  title.className = 'onboarding-title';
  title.textContent = '';
  const body = document.createElement('div');
  body.className = 'onboarding-steps';
  box.append(title, body);
  return box;
}

/** @param {boolean} active */
export function highlightLocationNav(active) {
  const button = document.querySelector('#game-nav [data-nav="location"]');
  if (button) button.classList.toggle('onboarding-target', active);
}

export function clearOnboardingNav() {
  for (const node of document.querySelectorAll('#game-nav .onboarding-target')) {
    node.classList.remove('onboarding-target');
  }
}
